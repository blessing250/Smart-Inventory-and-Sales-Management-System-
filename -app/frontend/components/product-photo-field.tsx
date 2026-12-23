'use client';

import Image from 'next/image';
import { Camera, ImagePlus, RotateCcw, SwitchCamera, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PRODUCT_PHOTO_MAX_BYTES, productPhotoError } from '@/shared/validation/product-photo';

type ProductPhotoFieldProps = {
  imageUrl?: string;
  selectedFile?: File;
  onSelectedFile: (file: File | undefined) => void;
  removeExisting: boolean;
  onRemoveExisting: (remove: boolean) => void;
  disabled?: boolean;
  onCameraOpenChange?: (open: boolean) => void;
  onValidationStateChange?: (validating: boolean) => void;
};

type CameraFacing = 'environment' | 'user';

function cameraMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      return 'Camera permission was denied. Allow camera access in your browser settings, or choose a photo from your device.';
    }
    if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
      return 'No camera was found. Choose a photo from your device instead.';
    }
    if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
      return 'The camera is already in use or unavailable. Close other camera apps and try again.';
    }
  }
  return 'Camera access is unavailable. Check your camera connection and browser permissions, or choose a photo from your device.';
}

async function captureJpeg(video: HTMLVideoElement) {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) throw new Error('The camera preview is not ready. Wait a moment and try again.');

  const maxDimension = 1920;
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot process the camera photo.');
  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  const toBlob = (quality: number) => new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The camera photo could not be created.')), 'image/jpeg', quality);
  });
  let blob = await toBlob(0.92);
  if (blob.size > PRODUCT_PHOTO_MAX_BYTES) {
    const reduce = Math.sqrt(PRODUCT_PHOTO_MAX_BYTES / blob.size) * 0.94;
    const reducedWidth = Math.max(1, Math.round(canvas.width * reduce));
    const reducedHeight = Math.max(1, Math.round(canvas.height * reduce));
    const reduced = document.createElement('canvas');
    reduced.width = reducedWidth;
    reduced.height = reducedHeight;
    const reducedContext = reduced.getContext('2d');
    if (!reducedContext) throw new Error('This browser cannot process the camera photo.');
    reducedContext.drawImage(canvas, 0, 0, reducedWidth, reducedHeight);
    blob = await new Promise<Blob>((resolve, reject) => {
      reduced.toBlob(value => value ? resolve(value) : reject(new Error('The camera photo could not be compressed.')), 'image/jpeg', 0.9);
    });
  }
  if (blob.size > PRODUCT_PHOTO_MAX_BYTES) throw new Error('This camera photo is still larger than 2 MiB. Move closer to the jewelry and try again.');
  return new File([blob], `product-photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
}

export function ProductPhotoField({ imageUrl, selectedFile, onSelectedFile, removeExisting, onRemoveExisting,
  disabled = false, onCameraOpenChange, onValidationStateChange }: ProductPhotoFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraRequestRef = useRef(0);
  const [fieldError, setFieldError] = useState('');
  const [validating, setValidating] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>('environment');
  const [cameraCount, setCameraCount] = useState(0);
  const [cameraPhoto, setCameraPhoto] = useState<File>();
  const previewUrl = useMemo(() => selectedFile ? URL.createObjectURL(selectedFile) : undefined, [selectedFile]);
  const cameraPreviewUrl = useMemo(() => cameraPhoto ? URL.createObjectURL(cameraPhoto) : undefined, [cameraPhoto]);

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  useEffect(() => () => { if (cameraPreviewUrl) URL.revokeObjectURL(cameraPreviewUrl); }, [cameraPreviewUrl]);

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setCameraStream(null);
  };

  const closeCamera = () => {
    cameraRequestRef.current += 1;
    stopTracks();
    setCameraOpen(false);
    onCameraOpenChange?.(false);
    setCameraPhoto(undefined);
    setCameraError('');
  };

  useEffect(() => () => {
    cameraRequestRef.current += 1;
    streamRef.current?.getTracks().forEach(track => track.stop());
  }, []);

  useEffect(() => {
    if (videoRef.current && cameraStream) {
      videoRef.current.srcObject = cameraStream;
      void videoRef.current.play().catch(() => {});
    }
  }, [cameraStream]);

  const startCamera = async (facing: CameraFacing) => {
    const request = ++cameraRequestRef.current;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setCameraStream(null);
    setCameraError('');
    setCameraPhoto(undefined);
    if (!window.isSecureContext) {
      setCameraError('Camera access requires HTTPS. Open BizFlow over HTTPS, or use localhost during development.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('This browser does not support camera access. Choose a photo from your device instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (request !== cameraRequestRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      setCameraStream(stream);
      setCameraFacing(facing);
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      setCameraCount(devices.filter(device => device.kind === 'videoinput').length);
    } catch (error) {
      if (request === cameraRequestRef.current) setCameraError(cameraMessage(error));
    }
  };

  const openCamera = () => {
    setCameraOpen(true);
    onCameraOpenChange?.(true);
    setCameraPhoto(undefined);
    void startCamera('environment');
  };

  const chooseFile = async (file?: File) => {
    if (!file) return;
    setValidating(true);
    onValidationStateChange?.(true);
    try {
      const problem = await productPhotoError(file);
      if (problem) {
        setFieldError(problem);
        if (inputRef.current) inputRef.current.value = '';
        return;
      }
      setFieldError('');
      onSelectedFile(file);
      onRemoveExisting(false);
      if (inputRef.current) inputRef.current.value = '';
    } catch {
      setFieldError('The selected file could not be read. Choose another image.');
      if (inputRef.current) inputRef.current.value = '';
    } finally {
      setValidating(false);
      onValidationStateChange?.(false);
    }
  };

  const capture = async () => {
    if (!videoRef.current) return;
    try {
      const file = await captureJpeg(videoRef.current);
      const problem = await productPhotoError(file);
      if (problem) throw new Error(problem);
      stopTracks();
      setCameraPhoto(file);
      setCameraError('');
    } catch (error) {
      setCameraError(error instanceof Error ? error.message : 'Unable to capture this photo.');
    }
  };

  const useCameraPhoto = () => {
    if (!cameraPhoto) return;
    onSelectedFile(cameraPhoto);
    onRemoveExisting(false);
    setFieldError('');
    closeCamera();
  };

  const preview = selectedFile ? previewUrl : removeExisting ? undefined : imageUrl;

  return (
    <section aria-label="Product photo" className="mt-4 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
      <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">Product Photo</h3>
      <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="relative flex h-40 w-40 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900">
          {preview ? <Image unoptimized fill sizes="160px" src={preview} alt="Product photo preview" className="object-contain" />
            : <div className="px-3 text-center text-sm text-gray-500 dark:text-gray-400">
              <ImagePlus className="mx-auto mb-2" size={28} />
              {removeExisting ? 'Photo will be removed when saved' : 'No product photo selected'}
            </div>}
        </div>
        <div className="flex flex-wrap content-start gap-2">
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
            aria-label="Choose a product photo from your device" onChange={event => void chooseFile(event.target.files?.[0])} />
          <button type="button" onClick={() => inputRef.current?.click()} disabled={disabled || validating}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:hover:bg-gray-700">
            <ImagePlus size={17} /> Choose from Device
          </button>
          <button type="button" onClick={openCamera} disabled={disabled || validating}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:hover:bg-gray-700">
            <Camera size={17} /> Take Photo
          </button>
          {(selectedFile || imageUrl) && !removeExisting && <button type="button"
            onClick={() => selectedFile ? onSelectedFile(undefined) : onRemoveExisting(true)} disabled={disabled || validating}
            className="inline-flex items-center gap-2 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950">
            <Trash2 size={17} /> Remove Photo
          </button>}
          {removeExisting && <button type="button" onClick={() => onRemoveExisting(false)} disabled={disabled || validating}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:hover:bg-gray-700">
            Undo Remove
          </button>}
          <p className="basis-full text-xs text-gray-500 dark:text-gray-400">JPEG, PNG or WebP. Maximum 2 MiB.</p>
          {fieldError && <p role="alert" className="basis-full text-sm text-red-700 dark:text-red-300">{fieldError}</p>}
        </div>
      </div>

      {cameraOpen && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 sm:p-6" role="presentation" onClick={event => {
        if (event.target === event.currentTarget) closeCamera();
      }}>
        <section role="dialog" aria-modal="true" aria-labelledby="product-camera-title" onKeyDown={event => {
          if (event.key === 'Escape') closeCamera();
        }}
          className="my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-4 shadow-2xl dark:bg-gray-800 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id="product-camera-title" className="text-lg font-semibold text-gray-900 dark:text-white">Take product photo</h2>
            <button type="button" aria-label="Close camera" onClick={closeCamera}
              className="rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-700"><X size={20} /></button>
          </div>
          <div className="relative mt-4 flex min-h-56 items-center justify-center overflow-hidden rounded-lg bg-black sm:min-h-80">
            {cameraPhoto ? <Image unoptimized fill sizes="100vw" src={cameraPreviewUrl!} alt="Captured product photo" className="object-contain" />
              : cameraStream ? <video ref={videoRef} autoPlay muted playsInline aria-label="Live camera preview" className="max-h-[60vh] w-full object-contain" />
                : <p className="px-5 text-center text-sm text-white">{cameraError || 'Starting camera…'}</p>}
          </div>
          {cameraError && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{cameraError}</p>}
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            {!cameraPhoto && cameraCount > 1 && <button type="button" onClick={() => void startCamera(cameraFacing === 'environment' ? 'user' : 'environment')}
              disabled={!cameraStream} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-gray-600">
              <SwitchCamera size={17} /> Switch camera
            </button>}
            {cameraPhoto ? <>
              <button type="button" onClick={() => void startCamera(cameraFacing)}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-600">
                <RotateCcw size={17} /> Retake
              </button>
              <button type="button" onClick={useCameraPhoto}
                className="min-h-11 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Use Photo</button>
            </> : <button type="button" onClick={() => void capture()} disabled={!cameraStream}
              className="min-h-11 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Capture Photo</button>}
            <button type="button" onClick={closeCamera}
              className="min-h-11 rounded-lg border border-gray-300 px-4 py-2 text-sm dark:border-gray-600">Cancel</button>
          </div>
        </section>
      </div>}
    </section>
  );
}
