/**
 * Encodes a mono Float32 PCM buffer as a 16-bit WAV Blob — what Bhashini's
 * ASR endpoint expects (audioFormat: 'wav', samplingRate: 16000), and what
 * the browser's MediaRecorder does NOT produce natively (Chrome only
 * records webm/opus). Resampling uses OfflineAudioContext — a native
 * platform feature — rather than a hand-rolled resampler.
 */

// Downmixes to mono and resamples to the target rate using the browser's
// own resampler (OfflineAudioContext), not custom DSP.
export async function resampleTo16k(audioBuffer, targetRate = 16000) {
  const offlineCtx = new OfflineAudioContext(1, Math.ceil(audioBuffer.duration * targetRate), targetRate);
  const source = offlineCtx.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(offlineCtx.destination);
  source.start();
  const rendered = await offlineCtx.startRendering();
  return rendered.getChannelData(0); // mono Float32Array at targetRate
}

// Standard 44-byte RIFF/WAVE header + 16-bit PCM samples.
export function encodeWav(samples, sampleRate = 16000) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);        // PCM fmt chunk size
  view.setUint16(20, 1, true);         // PCM format
  view.setUint16(22, 1, true);         // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate (1 channel * 2 bytes/sample)
  view.setUint16(32, 2, true);         // block align
  view.setUint16(34, 16, true);        // bits per sample
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

// A recorded MediaRecorder Blob (webm/opus) -> a 16kHz mono WAV Blob ready
// for Bhashini. Decodes via the browser's own audio decoder — no format-
// specific parsing of our own.
export async function blobToBhashiniWav(blob) {
  const arrayBuffer = await blob.arrayBuffer();
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
  const resampled = await resampleTo16k(audioBuffer, 16000);
  audioCtx.close();
  return encodeWav(resampled, 16000);
}

export async function blobToBase64(blob) {
  const buf = await blob.arrayBuffer();
  let binary = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}
