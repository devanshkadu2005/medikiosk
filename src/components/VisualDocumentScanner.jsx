import React, { useState, useRef, useEffect } from 'react';
import { 
  Camera, FileText, Upload, Sparkles, RefreshCw, CheckCircle2, 
  ShieldCheck, Tag, Video, VideoOff, Aperture, RotateCcw, AlertCircle, Edit3, Play
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SAMPLE_OCR_TEMPLATES, ocrEngine } from '../services/ocrEngine';

export default function VisualDocumentScanner({ scannedDoc, onDocScan, language = 'hi' }) {
  const { t } = useTranslation();
  // Input Modes: 'webcam' | 'upload' | 'preset' | 'text'
  const [scanMode, setScanMode] = useState('webcam');
  const [isScanning, setIsScanning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [capturedImage, setCapturedImage] = useState(null);
  const [activePreset, setActivePreset] = useState(SAMPLE_OCR_TEMPLATES[0]);
  const [scanFailed, setScanFailed] = useState(false);
  const [manualText, setManualText] = useState('');
  const [isEditingText, setIsEditingText] = useState(false);

  // Webcam Stream Refs & State
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(null);

  // Initialize or Stop Live Webcam Stream
  useEffect(() => {
    let streamInstance = null;

    const startCamera = async () => {
      setCameraError(null);
      try {
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({
            // Handwriting needs resolution. At 1280x720 a full A5 prescription leaves
            // roughly 20px of glyph height, which is where Tesseract starts inventing
            // characters ("Augmentin" -> "Augmestin", "tid" -> "hid"). Ask for 1920 and
            // let the browser fall back if the device cannot do it.
            video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
            audio: false
          });
          streamInstance = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
          setIsCameraActive(true);
        } else {
          setCameraError('Camera API not supported in this browser.');
        }
      } catch (err) {
        console.warn('Webcam Access Error:', err);
        setCameraError('Webcam access permission denied or no camera device found.');
        setIsCameraActive(false);
      }
    };

    if (scanMode === 'webcam' && !capturedImage) {
      startCamera();
    }

    return () => {
      if (streamInstance) {
        streamInstance.getTracks().forEach(track => track.stop());
      }
    };
  }, [scanMode, capturedImage]);

  // A failed read gives null: tell the patient, and attach nothing to the record.
  const deliverScan = (data) => {
    setScanFailed(!data);
    if (data) onDocScan(data);
  };

  // Capture Live Snapshot from Video Stream
  const handleCaptureSnapshot = async () => {
    if (!videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;

    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Default toDataURL quality is 0.92 but re-encoding a document photo softens the
    // thin strokes OCR depends on. 0.98 costs a few hundred KB and keeps them.
    const dataUrl = canvas.toDataURL('image/jpeg', 0.98);
    setCapturedImage(dataUrl);

    // Stop camera stream after capture
    if (video.srcObject) {
      video.srcObject.getTracks().forEach(track => track.stop());
      setIsCameraActive(false);
    }

    try {
      setIsScanning(true);
      setOcrProgress(10);
      const data = await ocrEngine.processDocumentImage(dataUrl, null, (prog) => setOcrProgress(prog));
      if (data?.rawText) setManualText(data.rawText);
      deliverScan(data);
    } catch (err) {
      console.error("Camera scan error:", err);
    } finally {
      setIsScanning(false);
      setOcrProgress(100);
    }
  };

  // Handle File Upload Scanning (PDF or Image)
  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    try {
      setIsScanning(true);
      setOcrProgress(10);

      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = async (e) => {
          setCapturedImage(e.target.result);
          try {
            const data = await ocrEngine.processDocumentImage(file, null, (prog) => setOcrProgress(prog));
            if (data?.rawText) setManualText(data.rawText);
            deliverScan(data);
          } finally {
            setIsScanning(false);
            setOcrProgress(100);
          }
        };
        reader.readAsDataURL(file);
      } else {
        // PDF or non-image document file
        setCapturedImage(null);
        const data = await ocrEngine.processDocumentImage(file, null, (prog) => setOcrProgress(prog));
        if (data?.rawText) setManualText(data.rawText);
        deliverScan(data);
      }
    } catch (err) {
      console.error("File upload OCR error:", err);
    } finally {
      setIsScanning(false);
      setOcrProgress(100);
    }
  };

  // Handle Preset Selection
  const handleScanPreset = async (preset) => {
    setActivePreset(preset);
    setCapturedImage(null);
    try {
      setIsScanning(true);
      setOcrProgress(50);
      const data = await ocrEngine.processDocumentImage(null, preset.id);
      if (data?.rawText) setManualText(data.rawText);
      deliverScan(data);
    } catch (err) {
      console.error("Preset scan error:", err);
    } finally {
      setIsScanning(false);
      setOcrProgress(100);
    }
  };

  // Parse Manually Typed / Edited Text
  const handleParseManualText = () => {
    if (!manualText.trim()) return;
    try {
      setIsScanning(true);
      const data = ocrEngine.transformRawTextToEntities(manualText);
      deliverScan(data);
    } finally {
      setIsScanning(false);
      setOcrProgress(100);
    }
  };

  const handleRetake = () => {
    setCapturedImage(null);
    setIsCameraActive(false);
  };

  return (
    <div className="bg-[#FFFDF1] border border-[#F7F4E1] rounded-2xl p-5 shadow-2xl space-y-6">
      {scanFailed && (
        <p role="alert" className="text-xs font-bold text-[#A62139]">
          Could not read that document. Try again, or type the text in by hand.
        </p>
      )}

      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F7F4E1] pb-3">
        <div className="flex items-center gap-2">
          <span className="p-2 rounded-xl bg-[#59C749]/10 text-[#245229] border border-[#59C749]/20">
            <Camera className="w-5 h-5" />
          </span>
          <div>
            <h4 className="font-bold text-sm text-[#142618]">Live OCR & PDF Prescription Scanner</h4>
            <p className="text-xs text-[#4E6552] font-mono text-[#1F7A3D]">Upload PDF, image, or scan live with camera</p>
          </div>
        </div>

        {/* Scan Mode Toggle */}
        <div className="flex items-center p-1 bg-[#FFFFFF] rounded-xl border border-[#F7F4E1] text-xs">
          <button
            onClick={() => { setScanMode('webcam'); handleRetake(); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all ${
              scanMode === 'webcam' ? 'bg-[#59C749] text-[#142618] shadow' : 'text-[#4E6552] hover:text-[#1D2E20]'
            }`}
          >
            <Video className="w-3.5 h-3.5" /> Live Camera
          </button>
          <button
            onClick={() => setScanMode('upload')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all ${
              scanMode === 'upload' ? 'bg-[#59C749] text-[#142618] shadow' : 'text-[#4E6552] hover:text-[#1D2E20]'
            }`}
          >
            <Upload className="w-3.5 h-3.5" /> Upload File/PDF
          </button>
          <button
            onClick={() => setScanMode('preset')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all ${
              scanMode === 'preset' ? 'bg-[#59C749] text-[#142618] shadow' : 'text-[#4E6552] hover:text-[#1D2E20]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" /> Demo Presets
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Live Camera / Captured Image Viewfinder (6 Cols) */}
        <div className="lg:col-span-6 space-y-3">
          <span className="text-xs font-bold text-[#4E6552] uppercase tracking-wider block">
            1. Document Camera Viewfinder
          </span>

          <div className="relative aspect-[4/3] bg-[#FFFFFF] rounded-2xl border-2 border-[#F7F4E1] overflow-hidden flex flex-col items-center justify-center p-2 shadow-inner">
            {/* Viewfinder Target Frame Overlay */}
            <div className="absolute inset-4 border-2 border-dashed border-[#4EBD3E]/50 rounded-xl pointer-events-none z-20 flex flex-col justify-between p-3">
              <div className="flex justify-between text-[10px] text-[#1F7A3D] font-mono uppercase bg-[#FFFDF1]/70 px-2 py-0.5 rounded w-fit">
                <span>[ALIGN DOCUMENT INSIDE FRAME]</span>
              </div>
              <div className="flex justify-between text-[10px] text-[#1F7A3D] font-mono uppercase bg-[#FFFDF1]/70 px-2 py-0.5 rounded w-fit self-end">
                <span>OCR & PDF TEXT PARSER READY</span>
              </div>
            </div>

            {/* Laser Line Scanning Animation */}
            {isScanning && (
              <div className="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#4EBD3E] to-transparent shadow-lg shadow-[#4EBD3E] animate-bounce top-1/2 z-30" />
            )}

            {/* MODE A: LIVE WEBCAM VIDEO STREAM */}
            {scanMode === 'webcam' && !capturedImage && (
              <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  /* object-cover CROPS the preview to fill the frame, so the guide box
                     showed a tighter view than the camera actually captures — you frame
                     the paper to what you can see and the edges land outside it.
                     object-contain makes the preview what-you-see-is-what-you-get. */
                  className="w-full h-full object-contain rounded-xl"
                />
                {!isCameraActive && (
                  <div className="absolute inset-0 bg-[#FFFDF1]/90 flex flex-col items-center justify-center p-4 text-center space-y-2 z-10">
                    <VideoOff className="w-8 h-8 text-[#526857]" />
                    <p className="text-xs text-[#4E6552] font-medium">
                      {cameraError || 'Camera initializing or stream inactive.'}
                    </p>
                    <button
                      onClick={() => setScanMode('preset')}
                      className="px-3 py-1.5 bg-[#F7F4E1] hover:bg-[#EFEAD5] text-[#1F7A3D] text-xs font-bold rounded-lg"
                    >
                      Use Demo Presets Instead
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* MODE B: CAPTURED SNAPSHOT OR UPLOADED IMAGE / PDF */}
            {(capturedImage || scanMode === 'upload') && (
              <div className="relative w-full h-full flex items-center justify-center">
                {capturedImage ? (
                  <img
                    src={capturedImage}
                    alt="Scanned Document Snapshot"
                    className="w-full h-full object-contain rounded-xl"
                  />
                ) : (
                  <div className="p-8 text-center space-y-3">
                    <Upload className="w-10 h-10 text-[#245229] mx-auto" />
                    <p className="text-xs text-[#33473A] font-bold">Upload PDF document or prescription image</p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,.pdf"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 bg-[#59C749] text-[#142618] font-bold text-xs rounded-xl shadow hover:bg-[#4EBD3E]"
                    >
                      Select File (.pdf / .png / .jpg)
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* MODE C: DEMO PRESETS PREVIEW */}
            {scanMode === 'preset' && !capturedImage && (
              <div className="w-full max-w-xs p-4 bg-[#FFFDF1]/90 border border-[#F7F4E1] rounded-xl text-left space-y-2 font-mono text-[11px] text-[#33473A] z-10">
                <div className="flex items-center justify-between border-b border-[#F7F4E1] pb-1.5">
                  <span className="font-bold text-[#1F7A3D] text-xs">{activePreset.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#F7F4E1] text-[9px] text-[#4E6552]">{activePreset.type}</span>
                </div>
                <pre className="text-[10px] text-[#4E6552] whitespace-pre-wrap font-mono max-h-32 overflow-hidden leading-relaxed">
                  {activePreset.rawText}
                </pre>
              </div>
            )}

            {/* Hidden Canvas for Canvas Snapshot */}
            <canvas ref={canvasRef} className="hidden" />

            {/* Camera Control Trigger Bar */}
            <div className="absolute bottom-4 z-40 flex items-center gap-3">
              {scanMode === 'webcam' && !capturedImage && isCameraActive && (
                <button
                  onClick={handleCaptureSnapshot}
                  disabled={isScanning}
                  className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-[#4EBD3E] to-[#4EBD3E] text-[#142618] font-extrabold text-xs rounded-xl shadow-xl hover:scale-105 transition-all"
                >
                  <Aperture className="w-4 h-4 animate-spin-slow" /> Capture & Scan Document
                </button>
              )}

              {capturedImage && (
                <button
                  onClick={handleRetake}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[#F7F4E1]/90 hover:bg-[#EFEAD5] text-[#1D2E20] font-bold text-xs rounded-xl border border-[#EFEAD5] shadow-lg"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#245229]" /> Retake / Scan Another
                </button>
              )}

              {scanMode === 'preset' && !capturedImage && (
                <div className="flex items-center gap-2">
                  {SAMPLE_OCR_TEMPLATES.map(preset => (
                    <button
                      key={preset.id}
                      onClick={() => handleScanPreset(preset)}
                      disabled={isScanning}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${
                        activePreset.id === preset.id
                          ? 'bg-[#59C749] text-[#142618] border-[#4EBD3E] shadow-md'
                          : 'bg-[#FFFDF1]/80 border-[#EFEAD5] text-[#33473A] hover:bg-[#F7F4E1]'
                      }`}
                    >
                      Scan {preset.type === 'PRESCRIPTION' ? 'Prescription' : 'Lab Report'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Extracted OCR Entities & Raw Text Inspector (6 Cols) */}
        <div className="lg:col-span-6 space-y-3">
          <span className="text-xs font-bold text-[#4E6552] uppercase tracking-wider block">
            2. Extracted Document Intelligence & OCR Text
          </span>

          {isScanning ? (
            <div className="p-8 rounded-2xl bg-[#FFFFFF] border border-[#F7F4E1] flex flex-col items-center justify-center space-y-3 min-h-[300px]">
              <RefreshCw className="w-8 h-8 text-[#245229] animate-spin" />
              <p className="text-xs font-bold text-[#1D2E20]">Reading Document Text & PDF Streams...</p>
              <div className="w-48 bg-[#FFFDF1] rounded-full h-2 overflow-hidden border border-[#F7F4E1]">
                <div
                  className="bg-gradient-to-r from-[#4EBD3E] to-[#4EBD3E] h-full transition-all duration-300"
                  style={{ width: `${ocrProgress || 30}%` }}
                />
              </div>
              <span className="text-[11px] font-mono text-[#1F7A3D] font-bold">{ocrProgress || 30}% Completed</span>
            </div>
          ) : scannedDoc ? (
            <div className="p-5 rounded-2xl bg-[#FFFFFF] border border-[#F7F4E1] space-y-4 min-h-[300px]">
              <div className="flex items-center justify-between border-b border-[#F7F4E1] pb-3">
                <span className="font-bold text-sm text-[#1F7A3D] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#1F7A3D]" /> {scannedDoc.docType} Digitized Entities
                </span>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[#59C749]/10 border border-[#59C749]/30 text-[#1F7A3D] text-[11px] font-mono font-bold">
                    ⚡ {scannedDoc.confidenceScore || 90}% AI Confidence
                  </span>
                  <span className="text-xs text-[#4E6552] font-mono">Date: {scannedDoc.date}</span>
                </div>
              </div>

              {/* Extracted Vitals Written on Paper */}
              {scannedDoc.vitalsFromDoc && Object.keys(scannedDoc.vitalsFromDoc).length > 0 && (
                <div className="space-y-2 p-3 bg-[#245229]/30 border border-[#59C749]/20 rounded-xl">
                  <span className="text-xs font-bold text-[#1F7A3D] uppercase tracking-wider block flex items-center gap-1.5">
                    🩺 Extracted Vitals (Written on Document)
                  </span>
                  <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                    {scannedDoc.vitalsFromDoc.blood_pressure && (
                      <div className="bg-[#FFFDF1] p-2 rounded-lg border border-[#F7F4E1]">
                        <span className="text-[#4E6552] block text-[10px]">Blood Pressure</span>
                        <span className="font-bold text-[#1F7A3D]">{scannedDoc.vitalsFromDoc.blood_pressure}</span>
                      </div>
                    )}
                    {scannedDoc.vitalsFromDoc.pulse_rate && (
                      <div className="bg-[#FFFDF1] p-2 rounded-lg border border-[#F7F4E1]">
                        <span className="text-[#4E6552] block text-[10px]">Pulse Rate</span>
                        <span className="font-bold text-[#1F7A3D]">{scannedDoc.vitalsFromDoc.pulse_rate}</span>
                      </div>
                    )}
                    {scannedDoc.vitalsFromDoc.spo2_percent && (
                      <div className="bg-[#FFFDF1] p-2 rounded-lg border border-[#F7F4E1]">
                        <span className="text-[#4E6552] block text-[10px]">Oxygen (SpO2)</span>
                        <span className="font-bold text-[#1F7A3D]">{scannedDoc.vitalsFromDoc.spo2_percent}</span>
                      </div>
                    )}
                    {scannedDoc.vitalsFromDoc.temperature && (
                      <div className="bg-[#FFFDF1] p-2 rounded-lg border border-[#F7F4E1]">
                        <span className="text-[#4E6552] block text-[10px]">Temperature</span>
                        <span className="font-bold text-[#1F7A3D]">{scannedDoc.vitalsFromDoc.temperature}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Extracted Written Clinical Notes & Doctor Advice */}
              {scannedDoc.clinicalNotes?.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-bold text-[#9A6B10] uppercase tracking-wider block">
                    Written Clinical Notes & OPD Impressions
                  </span>
                  <div className="space-y-1.5">
                    {scannedDoc.clinicalNotes.map((note, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-[#9A6B10]/10 border border-[#9A6B10]/20 text-xs text-[#9A6B10] font-medium">
                        📝 {note}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Extracted Active Medications */}
              {scannedDoc.medications?.length > 0 ? (
                <div className="space-y-2">
                  <span className="text-xs font-bold text-[#245229] uppercase tracking-wider block">
                    Prescribed Active Medications Extracted
                  </span>
                  <div className="space-y-2">
                    {scannedDoc.medications.map((m, idx) => {
                      // The badge used to be the literal string "ACTIVE" for every row,
                      // so a drug the doctor had STOPPED still showed green. Show the
                      // status the parser actually determined.
                      const status = m.status || 'ACTIVE';
                      const tone = {
                        DISCONTINUED: 'bg-[#A62139]/10 border-[#A62139]/40 text-[#A62139]',
                        CONDITIONAL:  'bg-[#9A6B10]/10 border-[#9A6B10]/40 text-[#9A6B10]',
                        ACTIVE:       'bg-[#1F7A3D]/10 border-[#1F7A3D]/30 text-[#1F7A3D]',
                      }[status] || 'bg-[#1F7A3D]/10 border-[#1F7A3D]/30 text-[#1F7A3D]';
                      const stopped = status === 'DISCONTINUED';
                      const hasTaper = m.taperSchedule && m.taperSchedule.length > 0;
                      return (
                      <div key={idx} className={`p-3 rounded-xl bg-[#FFFDF1] border ${hasTaper ? 'border-sky-500/40' : (stopped ? 'border-[#A62139]/30' : 'border-[#F7F4E1]')}`}>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2.5">
                            <span className="p-1.5 rounded-lg bg-[#59C749]/10 text-[#245229] border border-[#59C749]/20 font-bold text-xs">
                              💊
                            </span>
                            <div>
                              <span className={`font-bold ${stopped ? 'text-[#526857] line-through' : 'text-[#142618]'}`}>{m.name} {m.dosage}</span>
                              <span className="text-[#4E6552] block text-[11px]">
                                {m.frequency} ({m.duration})
                                {status === 'CONDITIONAL' && ' · take only when needed'}
                              </span>
                              {m.ocrCorrected && (
                                // Never silently correct a medicine name: show what the
                                // paper actually said so a clinician can overrule us.
                                <span className="text-[#9A6B10]/80 block text-[10px] font-mono">
                                  OCR read “{m.ocrOriginal}” — corrected
                                </span>
                              )}
                            </div>
                          </div>
                          <span className={`px-2 py-0.5 border rounded text-[10px] font-mono font-bold ${tone}`}>
                            {status}
                          </span>
                        </div>
                        {hasTaper && (
                          // A tapering schedule cannot be shown as one dose — the old
                          // parser kept only the first stage and silently dropped the
                          // rest. Show every stage the paper actually wrote instead.
                          <ol className="mt-2.5 pt-2.5 border-t border-[#F7F4E1] space-y-1">
                            {m.taperSchedule.map((stage, i) => (
                              <li key={i} className="text-[11px] text-sky-300 flex gap-2">
                                <span className="font-mono text-sky-500/70 shrink-0">{i + 1}.</span>
                                <span>{stage}</span>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    );})}
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] text-xs space-y-1.5">
                  <div className="flex items-center gap-2 text-[#9A6B10] font-bold">
                    <AlertCircle className="w-4 h-4" /> No specific medication patterns detected in scanned text
                  </div>
                  <p className="text-[#4E6552] text-[11px]">
                    You can view the raw scanned text below or edit/paste your prescription text directly to extract entities instantly.
                  </p>
                </div>
              )}

              {/* Extracted Lab Values */}
              {scannedDoc.investigations?.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-bold text-[#245229] uppercase tracking-wider block">
                    Pathology Laboratory Findings
                  </span>
                  <div className="space-y-2">
                    {scannedDoc.investigations.map((l, idx) => (
                      <div key={idx} className="p-3 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#1D2E20]">{l.testName}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[#142618] font-bold">{l.value}</span>
                          {l.isAbnormal && (
                            <span className="px-2 py-0.5 bg-[#9A6B10]/20 border border-[#9A6B10]/40 text-[#9A6B10] font-extrabold rounded text-[10px]">
                              {l.flag}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* RAW SCANNED TEXT INSPECTOR & MANUAL EDIT BOX */}
              <div className="pt-3 border-t border-[#F7F4E1] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#4E6552] uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#245229]" /> Scanned Document Text (OCR Stream)
                  </span>
                  <button
                    onClick={() => setIsEditingText(!isEditingText)}
                    className="text-[11px] font-bold text-[#245229] hover:text-[#1F7A3D] flex items-center gap-1"
                  >
                    <Edit3 className="w-3 h-3" /> {isEditingText ? 'Hide Editor' : 'Edit / Paste Text'}
                  </button>
                </div>

                {isEditingText ? (
                  <div className="space-y-2">
                    <textarea
                      value={manualText}
                      onChange={(e) => setManualText(e.target.value)}
                      placeholder="Paste or type prescription text here (e.g. Tab Lisinopril 10mg once daily...)"
                      className="w-full bg-[#FFFDF1] border border-[#F7F4E1] rounded-xl p-3 text-xs text-[#142618] font-mono focus:outline-none focus:border-[#59C749] h-28"
                    />
                    <button
                      onClick={handleParseManualText}
                      className="px-4 py-2 bg-[#59C749] text-[#142618] font-bold text-xs rounded-xl shadow hover:bg-[#4EBD3E] flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" /> Parse Prescription Text Now
                    </button>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-[#FFFDF1] border border-[#F7F4E1] font-mono text-[11px] text-[#33473A] max-h-32 overflow-y-auto whitespace-pre-wrap">
                    {scannedDoc.rawText || manualText || 'No text extracted from document file yet.'}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
