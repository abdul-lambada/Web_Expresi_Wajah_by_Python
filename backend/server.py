from fastapi import FastAPI, APIRouter, File, UploadFile, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
import uuid
from datetime import datetime, timezone
import base64
from io import BytesIO
from PIL import Image
import cv2
import numpy as np
from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ.get('MONGO_URL', 'mongodb://localhost:27017')
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ.get('DB_NAME', 'facial_expression_db')]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Get API key
API_KEY = os.environ.get('EMERGENT_LLM_KEY', '')

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Define Models
class EmotionDetection(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    emotion: str
    confidence: str
    description: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    image_data: Optional[str] = None

class EmotionDetectionCreate(BaseModel):
    emotion: str
    confidence: str
    description: str
    image_data: Optional[str] = None

class DetectEmotionRequest(BaseModel):
    image: str  # base64 encoded image

class DetectEmotionResponse(BaseModel):
    emotion: str
    confidence: str
    description: str

# Helper function to process image
def preprocess_image(image_base64: str) -> str:
    """Validate and return base64 image"""
    try:
        # Remove data URL prefix if present
        if 'base64,' in image_base64:
            image_base64 = image_base64.split('base64,')[1]
        
        # Decode to verify it's valid
        image_data = base64.b64decode(image_base64)
        img = Image.open(BytesIO(image_data))
        
        # Convert to RGB if needed
        if img.mode != 'RGB':
            img = img.convert('RGB')
        
        # Resize if too large
        max_size = 1024
        if img.width > max_size or img.height > max_size:
            img.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
        
        # Convert back to base64
        buffered = BytesIO()
        img.save(buffered, format="JPEG")
        img_base64 = base64.b64encode(buffered.getvalue()).decode('utf-8')
        
        return img_base64
    except Exception as e:
        logger.error(f"Error preprocessing image: {str(e)}")
        raise HTTPException(status_code=400, detail="Invalid image data")

# Detect emotion using OpenAI Vision
async def detect_emotion_from_image(image_base64: str) -> dict:
    """Use OpenAI Vision to detect facial expression"""
    try:
        # Create chat instance
        chat = LlmChat(
            api_key=API_KEY,
            session_id=f"emotion_detect_{uuid.uuid4()}",
            system_message="You are an expert in facial expression analysis. Analyze the facial expression in the image and identify the primary emotion. Return your response in this exact format: 'Emotion: [emotion], Confidence: [high/medium/low], Description: [brief description]'. The emotion should be one of: Happy, Sad, Angry, Fear, Surprise, Disgust, Neutral."
        ).with_model("openai", "gpt-4o-mini")
        
        # Create image content
        image_content = ImageContent(image_base64=image_base64)
        
        # Create message
        user_message = UserMessage(
            text="Analyze this facial expression and tell me the emotion. Please respond in the exact format specified.",
            file_contents=[image_content]
        )
        
        # Get response
        response = await chat.send_message(user_message)
        
        # Parse response
        emotion = "Unknown"
        confidence = "medium"
        description = response
        
        # Try to extract structured data
        if "Emotion:" in response:
            parts = response.split(", ")
            for part in parts:
                if part.startswith("Emotion:"):
                    emotion = part.replace("Emotion:", "").strip()
                elif "Confidence:" in part:
                    confidence = part.split("Confidence:")[1].strip().split(",")[0]
                elif "Description:" in part:
                    description = part.split("Description:")[1].strip()
        
        return {
            "emotion": emotion,
            "confidence": confidence,
            "description": description
        }
        
    except Exception as e:
        logger.error(f"Error detecting emotion: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Error detecting emotion: {str(e)}")

# Routes
@api_router.get("/")
async def root():
    return {"message": "Facial Expression Detection API", "status": "active"}

@api_router.post("/detect-emotion", response_model=DetectEmotionResponse)
async def detect_emotion(request: DetectEmotionRequest):
    """Detect emotion from base64 encoded image"""
    try:
        # Preprocess image
        processed_image = preprocess_image(request.image)
        
        # Detect emotion
        result = await detect_emotion_from_image(processed_image)
        
        return DetectEmotionResponse(**result)
        
    except HTTPException as he:
        raise he
    except Exception as e:
        logger.error(f"Error in detect_emotion endpoint: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/detection-history", response_model=EmotionDetection)
async def create_detection_history(input: EmotionDetectionCreate):
    """Save detection result to history"""
    try:
        detection_obj = EmotionDetection(**input.model_dump())
        
        # Convert to dict and serialize datetime to ISO string for MongoDB
        doc = detection_obj.model_dump()
        doc['timestamp'] = doc['timestamp'].isoformat()
        
        _ = await db.detections.insert_one(doc)
        return detection_obj
    except Exception as e:
        logger.error(f"Error saving detection history: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/detection-history", response_model=List[EmotionDetection])
async def get_detection_history():
    """Get detection history"""
    try:
        # Exclude MongoDB's _id field from the query results
        detections = await db.detections.find({}, {"_id": 0}).sort("timestamp", -1).limit(50).to_list(50)
        
        # Convert ISO string timestamps back to datetime objects
        for detection in detections:
            if isinstance(detection['timestamp'], str):
                detection['timestamp'] = datetime.fromisoformat(detection['timestamp'])
        
        return detections
    except Exception as e:
        logger.error(f"Error fetching detection history: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.delete("/detection-history")
async def clear_detection_history():
    """Clear all detection history"""
    try:
        result = await db.detections.delete_many({})
        return {"message": f"Deleted {result.deleted_count} records"}
    except Exception as e:
        logger.error(f"Error clearing detection history: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()