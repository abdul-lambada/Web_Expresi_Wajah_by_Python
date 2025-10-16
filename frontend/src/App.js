import { useState, useRef, useEffect } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import axios from "axios";
import { Camera, Upload, History, Trash2, Video, VideoOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const Home = () => {
  const [activeMode, setActiveMode] = useState("webcam"); // webcam or upload
  const [isWebcamActive, setIsWebcamActive] = useState(false);
  const [capturedImage, setCapturedImage] = useState(null);
  const [detectionResult, setDetectionResult] = useState(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [detectionHistory, setDetectionHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const streamRef = useRef(null);

  // Fetch detection history
  const fetchHistory = async () => {
    try {
      const response = await axios.get(`${API}/detection-history`);
      setDetectionHistory(response.data);
    } catch (error) {
      console.error("Error fetching history:", error);
      toast.error("Gagal memuat riwayat deteksi");
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  // Start webcam
  const startWebcam = async () => {
    try {
      // Check if mediaDevices is available
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast.error("Browser Anda tidak mendukung akses webcam");
        return;
      }

      // Request camera access with flexible constraints
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { 
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false 
      });
      
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        streamRef.current = stream;
        
        // Wait for video to be ready
        await new Promise((resolve) => {
          videoRef.current.onloadedmetadata = () => {
            videoRef.current.play();
            resolve();
          };
        });
        
        setIsWebcamActive(true);
        toast.success("Webcam berhasil diaktifkan!");
      }
    } catch (error) {
      console.error("Error accessing webcam:", error);
      
      let errorMessage = "Gagal mengakses webcam. ";
      
      if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
        errorMessage += "Izin ditolak. Silakan berikan izin akses kamera di browser Anda.";
      } else if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
        errorMessage += "Kamera tidak ditemukan. Pastikan kamera terhubung.";
      } else if (error.name === "NotReadableError" || error.name === "TrackStartError") {
        errorMessage += "Kamera sedang digunakan aplikasi lain. Tutup aplikasi lain dan coba lagi.";
      } else if (error.name === "OverconstrainedError") {
        errorMessage += "Spesifikasi kamera tidak sesuai. Coba lagi.";
      } else if (error.name === "SecurityError") {
        errorMessage += "Akses ditolak karena alasan keamanan. Pastikan Anda mengakses melalui HTTPS.";
      } else {
        errorMessage += error.message || "Error tidak diketahui.";
      }
      
      toast.error(errorMessage, { duration: 5000 });
    }
  };

  // Stop webcam
  const stopWebcam = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      setIsWebcamActive(false);
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      toast.info("Webcam dimatikan");
    }
  };

  // Capture image from webcam
  const captureImage = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d');
      
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = canvas.toDataURL('image/jpeg');
      
      setCapturedImage(imageData);
      setDetectionResult(null);
      toast.success("Gambar berhasil ditangkap");
    }
  };

  // Handle file upload
  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        toast.error("File harus berupa gambar");
        return;
      }
      
      const reader = new FileReader();
      reader.onload = (e) => {
        setCapturedImage(e.target.result);
        setDetectionResult(null);
        toast.success("Gambar berhasil diunggah");
      };
      reader.readAsDataURL(file);
    }
  };

  // Detect emotion
  const detectEmotion = async () => {
    if (!capturedImage) {
      toast.error("Silakan tangkap atau unggah gambar terlebih dahulu");
      return;
    }

    setIsDetecting(true);
    try {
      const response = await axios.post(`${API}/detect-emotion`, {
        image: capturedImage
      });

      const result = response.data;
      setDetectionResult(result);
      
      // Save to history
      await axios.post(`${API}/detection-history`, {
        emotion: result.emotion,
        confidence: result.confidence,
        description: result.description,
        image_data: capturedImage.substring(0, 500) // Store preview only
      });
      
      // Refresh history
      fetchHistory();
      
      toast.success(`Emosi terdeteksi: ${result.emotion}`);
    } catch (error) {
      console.error("Error detecting emotion:", error);
      toast.error("Gagal mendeteksi emosi. Silakan coba lagi.");
    } finally {
      setIsDetecting(false);
    }
  };

  // Clear history
  const clearHistory = async () => {
    try {
      await axios.delete(`${API}/detection-history`);
      setDetectionHistory([]);
      toast.success("Riwayat berhasil dihapus");
    } catch (error) {
      console.error("Error clearing history:", error);
      toast.error("Gagal menghapus riwayat");
    }
  };

  // Get emotion emoji
  const getEmotionEmoji = (emotion) => {
    const emojiMap = {
      'Happy': '😊',
      'Sad': '😢',
      'Angry': '😠',
      'Fear': '😨',
      'Surprise': '😲',
      'Disgust': '🤢',
      'Neutral': '😐'
    };
    return emojiMap[emotion] || '🙂';
  };

  // Get confidence color
  const getConfidenceColor = (confidence) => {
    const lowerConf = confidence?.toLowerCase() || '';
    if (lowerConf.includes('high')) return 'text-green-600';
    if (lowerConf.includes('medium')) return 'text-yellow-600';
    return 'text-orange-600';
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-cyan-50 to-teal-50">
      <Toaster position="top-center" richColors />
      
      {/* Header */}
      <div className="backdrop-blur-md bg-white/70 border-b border-blue-100 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl sm:text-4xl font-bold bg-gradient-to-r from-blue-600 to-teal-600 bg-clip-text text-transparent" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>
                Deteksi Ekspresi Wajah
              </h1>
              <p className="text-sm sm:text-base text-gray-600 mt-1" style={{ fontFamily: 'Inter, sans-serif' }}>Analisis emosi wajah menggunakan AI</p>
            </div>
            <Button
              data-testid="history-toggle-btn"
              onClick={() => setShowHistory(!showHistory)}
              variant="outline"
              className="rounded-full hover:bg-blue-50 transition-colors border-blue-200"
            >
              <History className="w-4 h-4 mr-2" />
              Riwayat
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid lg:grid-cols-2 gap-8">
          {/* Left Panel - Capture/Upload */}
          <div className="space-y-6">
            {/* Mode Selector */}
            <Card className="backdrop-blur-md bg-white/90 border-blue-100 shadow-lg">
              <CardHeader>
                <CardTitle className="text-xl" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>Mode Deteksi</CardTitle>
                <CardDescription style={{ fontFamily: 'Inter, sans-serif' }}>Pilih metode input gambar</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex gap-3">
                  <Button
                    data-testid="webcam-mode-btn"
                    onClick={() => {
                      setActiveMode("webcam");
                      setCapturedImage(null);
                      setDetectionResult(null);
                    }}
                    variant={activeMode === "webcam" ? "default" : "outline"}
                    className={`flex-1 rounded-xl transition-all ${activeMode === "webcam" ? 'bg-gradient-to-r from-blue-500 to-teal-500 hover:from-blue-600 hover:to-teal-600' : 'hover:bg-blue-50 border-blue-200'}`}
                  >
                    <Camera className="w-4 h-4 mr-2" />
                    Webcam
                  </Button>
                  <Button
                    data-testid="upload-mode-btn"
                    onClick={() => {
                      setActiveMode("upload");
                      stopWebcam();
                      setCapturedImage(null);
                      setDetectionResult(null);
                    }}
                    variant={activeMode === "upload" ? "default" : "outline"}
                    className={`flex-1 rounded-xl transition-all ${activeMode === "upload" ? 'bg-gradient-to-r from-blue-500 to-teal-500 hover:from-blue-600 hover:to-teal-600' : 'hover:bg-blue-50 border-blue-200'}`}
                  >
                    <Upload className="w-4 h-4 mr-2" />
                    Unggah
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Webcam/Upload Area */}
            <Card className="backdrop-blur-md bg-white/90 border-blue-100 shadow-lg">
              <CardContent className="pt-6">
                {activeMode === "webcam" ? (
                  <div className="space-y-4">
                    <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden">
                      {isWebcamActive ? (
                        <video
                          data-testid="webcam-video"
                          ref={videoRef}
                          autoPlay
                          playsInline
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="flex items-center justify-center h-full text-gray-400">
                          <div className="text-center">
                            <VideoOff className="w-16 h-16 mx-auto mb-4" />
                            <p style={{ fontFamily: 'Inter, sans-serif' }}>Webcam tidak aktif</p>
                          </div>
                        </div>
                      )}
                    </div>
                    <canvas ref={canvasRef} className="hidden" />
                    <div className="flex gap-3">
                      {!isWebcamActive ? (
                        <Button
                          data-testid="start-webcam-btn"
                          onClick={startWebcam}
                          className="flex-1 bg-gradient-to-r from-blue-500 to-teal-500 hover:from-blue-600 hover:to-teal-600 rounded-xl"
                        >
                          <Video className="w-4 h-4 mr-2" />
                          Aktifkan Webcam
                        </Button>
                      ) : (
                        <>
                          <Button
                            data-testid="capture-btn"
                            onClick={captureImage}
                            className="flex-1 bg-gradient-to-r from-blue-500 to-teal-500 hover:from-blue-600 hover:to-teal-600 rounded-xl"
                          >
                            <Camera className="w-4 h-4 mr-2" />
                            Tangkap
                          </Button>
                          <Button
                            data-testid="stop-webcam-btn"
                            onClick={stopWebcam}
                            variant="outline"
                            className="rounded-xl hover:bg-red-50 border-red-200 text-red-600"
                          >
                            <VideoOff className="w-4 h-4 mr-2" />
                            Matikan
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div 
                      onClick={() => fileInputRef.current?.click()}
                      className="relative aspect-video bg-gradient-to-br from-blue-100 to-teal-100 rounded-xl overflow-hidden cursor-pointer border-2 border-dashed border-blue-300 hover:border-blue-400 transition-colors flex items-center justify-center"
                    >
                      {capturedImage && activeMode === "upload" ? (
                        <img src={capturedImage} alt="Uploaded" className="w-full h-full object-contain" />
                      ) : (
                        <div className="text-center text-gray-600">
                          <Upload className="w-16 h-16 mx-auto mb-4" />
                          <p style={{ fontFamily: 'Inter, sans-serif' }}>Klik untuk unggah gambar</p>
                        </div>
                      )}
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                      data-testid="file-input"
                    />
                    <Button
                      data-testid="upload-btn"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full bg-gradient-to-r from-blue-500 to-teal-500 hover:from-blue-600 hover:to-teal-600 rounded-xl"
                    >
                      <Upload className="w-4 h-4 mr-2" />
                      Pilih Gambar
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Captured Image Preview */}
            {capturedImage && (
              <Card className="backdrop-blur-md bg-white/90 border-blue-100 shadow-lg">
                <CardHeader>
                  <CardTitle className="text-lg" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>Gambar Ditangkap</CardTitle>
                </CardHeader>
                <CardContent>
                  <img src={capturedImage} alt="Captured" className="w-full rounded-lg" />
                  <Button
                    data-testid="detect-emotion-btn"
                    onClick={detectEmotion}
                    disabled={isDetecting}
                    className="w-full mt-4 bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 rounded-xl"
                  >
                    {isDetecting ? "Mendeteksi..." : "Deteksi Emosi"}
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right Panel - Results */}
          <div className="space-y-6">
            {/* Detection Result */}
            {detectionResult && (
              <Card className="backdrop-blur-md bg-white/90 border-blue-100 shadow-lg">
                <CardHeader>
                  <CardTitle className="text-xl" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>Hasil Deteksi</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-center space-y-4">
                    <div className="text-8xl">{getEmotionEmoji(detectionResult.emotion)}</div>
                    <div>
                      <h3 className="text-3xl font-bold text-gray-800 mb-2" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>
                        {detectionResult.emotion}
                      </h3>
                      <p className={`text-lg font-semibold ${getConfidenceColor(detectionResult.confidence)}`} style={{ fontFamily: 'Inter, sans-serif' }}>
                        Kepercayaan: {detectionResult.confidence}
                      </p>
                    </div>
                    <div className="bg-blue-50 p-4 rounded-xl">
                      <p className="text-gray-700" style={{ fontFamily: 'Inter, sans-serif' }}>
                        {detectionResult.description}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* History Panel */}
            {showHistory && (
              <Card className="backdrop-blur-md bg-white/90 border-blue-100 shadow-lg">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-xl" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>Riwayat Deteksi</CardTitle>
                    {detectionHistory.length > 0 && (
                      <Button
                        data-testid="clear-history-btn"
                        onClick={clearHistory}
                        variant="ghost"
                        size="sm"
                        className="text-red-600 hover:text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        Hapus
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3 max-h-96 overflow-y-auto">
                    {detectionHistory.length === 0 ? (
                      <p className="text-center text-gray-500 py-8" style={{ fontFamily: 'Inter, sans-serif' }}>Belum ada riwayat deteksi</p>
                    ) : (
                      detectionHistory.map((item, index) => (
                        <div key={item.id || index} data-testid={`history-item-${index}`} className="bg-gradient-to-r from-blue-50 to-teal-50 p-4 rounded-xl border border-blue-100">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <span className="text-3xl">{getEmotionEmoji(item.emotion)}</span>
                              <div>
                                <p className="font-semibold text-gray-800" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>{item.emotion}</p>
                                <p className="text-sm text-gray-600" style={{ fontFamily: 'Inter, sans-serif' }}>
                                  {new Date(item.timestamp).toLocaleString('id-ID')}
                                </p>
                              </div>
                            </div>
                            <span className={`text-sm font-medium ${getConfidenceColor(item.confidence)}`} style={{ fontFamily: 'Inter, sans-serif' }}>
                              {item.confidence}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Info Card */}
            {!detectionResult && (
              <Card className="backdrop-blur-md bg-gradient-to-br from-blue-100 to-teal-100 border-blue-200 shadow-lg">
                <CardHeader>
                  <CardTitle className="text-xl" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>Cara Penggunaan</CardTitle>
                </CardHeader>
                <CardContent>
                  <ol className="space-y-2 text-gray-700 mb-4" style={{ fontFamily: 'Inter, sans-serif' }}>
                    <li className="flex items-start">
                      <span className="font-bold mr-2">1.</span>
                      <span>Pilih mode Webcam atau Unggah gambar</span>
                    </li>
                    <li className="flex items-start">
                      <span className="font-bold mr-2">2.</span>
                      <span>Tangkap foto dari webcam atau unggah file gambar</span>
                    </li>
                    <li className="flex items-start">
                      <span className="font-bold mr-2">3.</span>
                      <span>Klik tombol "Deteksi Emosi" untuk menganalisis ekspresi wajah</span>
                    </li>
                    <li className="flex items-start">
                      <span className="font-bold mr-2">4.</span>
                      <span>Lihat hasil deteksi dan riwayat analisis sebelumnya</span>
                    </li>
                  </ol>
                  <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-sm">
                    <p className="font-semibold text-yellow-800 mb-1">💡 Troubleshooting Webcam:</p>
                    <ul className="text-yellow-700 space-y-1 text-xs">
                      <li>• Pastikan browser meminta izin akses kamera</li>
                      <li>• Klik ikon kamera di address bar untuk mengatur izin</li>
                      <li>• Pastikan kamera tidak sedang digunakan aplikasi lain</li>
                      <li>• Coba refresh halaman jika gagal</li>
                      <li>• Gunakan mode Upload jika webcam bermasalah</li>
                    </ul>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
        </Routes>
      </BrowserRouter>
    </div>
  );
}

export default App;