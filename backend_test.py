import requests
import sys
import base64
from datetime import datetime
import json
from io import BytesIO
from PIL import Image

class FacialExpressionAPITester:
    def __init__(self, base_url="https://facial-mood-detect.preview.emergentagent.com/api"):
        self.base_url = base_url
        self.tests_run = 0
        self.tests_passed = 0
        self.test_results = []

    def log_test(self, name, success, details=""):
        """Log test result"""
        self.tests_run += 1
        if success:
            self.tests_passed += 1
            print(f"✅ {name} - PASSED")
        else:
            print(f"❌ {name} - FAILED: {details}")
        
        self.test_results.append({
            "test": name,
            "success": success,
            "details": details
        })

    def create_test_image_base64(self):
        """Create a simple test image in base64 format"""
        try:
            # Create a simple 100x100 RGB image
            img = Image.new('RGB', (100, 100), color='white')
            
            # Convert to base64
            buffered = BytesIO()
            img.save(buffered, format="JPEG")
            img_base64 = base64.b64encode(buffered.getvalue()).decode('utf-8')
            
            return f"data:image/jpeg;base64,{img_base64}"
        except Exception as e:
            print(f"Error creating test image: {str(e)}")
            return None

    def test_health_check(self):
        """Test API health check endpoint"""
        try:
            response = requests.get(f"{self.base_url}/", timeout=10)
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            if success:
                data = response.json()
                details += f", Message: {data.get('message', 'N/A')}"
            self.log_test("Health Check", success, details)
            return success
        except Exception as e:
            self.log_test("Health Check", False, str(e))
            return False

    def test_detect_emotion(self):
        """Test emotion detection endpoint"""
        try:
            test_image = self.create_test_image_base64()
            if not test_image:
                self.log_test("Detect Emotion", False, "Failed to create test image")
                return False

            payload = {"image": test_image}
            response = requests.post(
                f"{self.base_url}/detect-emotion", 
                json=payload,
                headers={'Content-Type': 'application/json'},
                timeout=30
            )
            
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            
            if success:
                data = response.json()
                required_fields = ['emotion', 'confidence', 'description']
                missing_fields = [field for field in required_fields if field not in data]
                
                if missing_fields:
                    success = False
                    details += f", Missing fields: {missing_fields}"
                else:
                    details += f", Emotion: {data.get('emotion')}, Confidence: {data.get('confidence')}"
            else:
                try:
                    error_data = response.json()
                    details += f", Error: {error_data.get('detail', 'Unknown error')}"
                except:
                    details += f", Response: {response.text[:100]}"
            
            self.log_test("Detect Emotion", success, details)
            return success, response.json() if success else {}
            
        except Exception as e:
            self.log_test("Detect Emotion", False, str(e))
            return False, {}

    def test_save_detection_history(self, emotion_data=None):
        """Test saving detection to history"""
        try:
            if not emotion_data:
                emotion_data = {
                    "emotion": "Happy",
                    "confidence": "high",
                    "description": "Test detection result",
                    "image_data": "test_image_data"
                }

            response = requests.post(
                f"{self.base_url}/detection-history",
                json=emotion_data,
                headers={'Content-Type': 'application/json'},
                timeout=10
            )
            
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            
            if success:
                data = response.json()
                required_fields = ['id', 'emotion', 'confidence', 'description', 'timestamp']
                missing_fields = [field for field in required_fields if field not in data]
                
                if missing_fields:
                    success = False
                    details += f", Missing fields: {missing_fields}"
                else:
                    details += f", ID: {data.get('id')}, Emotion: {data.get('emotion')}"
            else:
                try:
                    error_data = response.json()
                    details += f", Error: {error_data.get('detail', 'Unknown error')}"
                except:
                    details += f", Response: {response.text[:100]}"
            
            self.log_test("Save Detection History", success, details)
            return success, response.json() if success else {}
            
        except Exception as e:
            self.log_test("Save Detection History", False, str(e))
            return False, {}

    def test_get_detection_history(self):
        """Test getting detection history"""
        try:
            response = requests.get(f"{self.base_url}/detection-history", timeout=10)
            
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            
            if success:
                data = response.json()
                if isinstance(data, list):
                    details += f", Records count: {len(data)}"
                    if len(data) > 0:
                        # Check first record structure
                        first_record = data[0]
                        required_fields = ['id', 'emotion', 'confidence', 'description', 'timestamp']
                        missing_fields = [field for field in required_fields if field not in first_record]
                        if missing_fields:
                            details += f", Missing fields in records: {missing_fields}"
                else:
                    success = False
                    details += ", Response is not a list"
            else:
                try:
                    error_data = response.json()
                    details += f", Error: {error_data.get('detail', 'Unknown error')}"
                except:
                    details += f", Response: {response.text[:100]}"
            
            self.log_test("Get Detection History", success, details)
            return success, response.json() if success else []
            
        except Exception as e:
            self.log_test("Get Detection History", False, str(e))
            return False, []

    def test_clear_detection_history(self):
        """Test clearing detection history"""
        try:
            response = requests.delete(f"{self.base_url}/detection-history", timeout=10)
            
            success = response.status_code == 200
            details = f"Status: {response.status_code}"
            
            if success:
                data = response.json()
                if 'message' in data:
                    details += f", Message: {data['message']}"
                else:
                    details += ", No message in response"
            else:
                try:
                    error_data = response.json()
                    details += f", Error: {error_data.get('detail', 'Unknown error')}"
                except:
                    details += f", Response: {response.text[:100]}"
            
            self.log_test("Clear Detection History", success, details)
            return success
            
        except Exception as e:
            self.log_test("Clear Detection History", False, str(e))
            return False

    def run_comprehensive_test(self):
        """Run all tests in sequence"""
        print("🚀 Starting Facial Expression API Tests...")
        print(f"Testing against: {self.base_url}")
        print("=" * 60)

        # Test 1: Health check
        if not self.test_health_check():
            print("❌ Health check failed - stopping tests")
            return False

        # Test 2: Clear history first (to start clean)
        self.test_clear_detection_history()

        # Test 3: Test emotion detection
        emotion_success, emotion_result = self.test_detect_emotion()
        
        # Test 4: Save detection to history
        if emotion_success:
            self.test_save_detection_history(emotion_result)
        else:
            # Test with mock data if emotion detection failed
            self.test_save_detection_history()

        # Test 5: Get detection history
        self.test_get_detection_history()

        # Test 6: Clear history again
        self.test_clear_detection_history()

        # Test 7: Verify history is empty
        success, history = self.test_get_detection_history()
        if success and len(history) == 0:
            self.log_test("Verify History Cleared", True, "History is empty as expected")
        else:
            self.log_test("Verify History Cleared", False, f"History still contains {len(history) if success else 'unknown'} records")

        return True

    def print_summary(self):
        """Print test summary"""
        print("\n" + "=" * 60)
        print("📊 TEST SUMMARY")
        print("=" * 60)
        print(f"Total Tests: {self.tests_run}")
        print(f"Passed: {self.tests_passed}")
        print(f"Failed: {self.tests_run - self.tests_passed}")
        print(f"Success Rate: {(self.tests_passed/self.tests_run*100):.1f}%" if self.tests_run > 0 else "0%")
        
        if self.tests_passed == self.tests_run:
            print("🎉 All tests passed!")
        else:
            print("⚠️  Some tests failed. Check the details above.")
        
        return self.tests_passed == self.tests_run

def main():
    tester = FacialExpressionAPITester()
    
    try:
        tester.run_comprehensive_test()
        success = tester.print_summary()
        return 0 if success else 1
    except KeyboardInterrupt:
        print("\n❌ Tests interrupted by user")
        return 1
    except Exception as e:
        print(f"\n❌ Unexpected error: {str(e)}")
        return 1

if __name__ == "__main__":
    sys.exit(main())