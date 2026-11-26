import React, { useEffect, useRef, useState } from 'react';
import { Move, RotateCcw, Sparkles, Upload, X, ZoomIn } from 'lucide-react';
import { uploadFile } from '../lib/api';

export function ImageCropModal({
  file,
  mode,
  onClose,
  onUploaded,
}: {
  file: File;
  mode: 'avatar' | 'banner';
  onClose: () => void;
  onUploaded: (url: string) => void;
}) {
  const [imgSrc, setImgSrc] = useState<string>('');
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number }>({ x: 0, y: 0, ox: 0, oy: 0 });
  const imgRef = useRef<HTMLImageElement | null>(null);

  const isGif = file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');
  const frameW = mode === 'avatar' ? 280 : 480;
  const frameH = mode === 'avatar' ? 280 : 160;

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setImgSrc(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  const baseScale = Math.max(frameW / imgSize.w, frameH / imgSize.h);
  const effectiveScale = baseScale * zoom;

  const clampOffset = (nx: number, ny: number, z = zoom) => {
    const scale = baseScale * z;
    const maxOffsetX = Math.max(0, (imgSize.w * scale - frameW) / 2);
    const maxOffsetY = Math.max(0, (imgSize.h * scale - frameH) / 2);
    return {
      x: Math.max(-maxOffsetX, Math.min(maxOffsetX, nx)),
      y: Math.max(-maxOffsetY, Math.min(maxOffsetY, ny)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset(clampOffset(dragStartRef.current.ox + dx, dragStartRef.current.oy + dy));
  };

  const handlePointerUp = () => {
    setDragging(false);
  };

  const handleSaveOriginal = async () => {
    setUploading(true);
    setError(null);
    try {
      const res = await uploadFile(file);
      onUploaded(res.url);
    } catch (err: any) {
      setError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveCropped = async () => {
    if (!imgRef.current) return;
    setUploading(true);
    setError(null);
    try {
      const outW = mode === 'avatar' ? 512 : 1200;
      const outH = mode === 'avatar' ? 512 : 400;
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas not supported.');

      const ratio = outW / frameW;
      const drawW = imgSize.w * effectiveScale * ratio;
      const drawH = imgSize.h * effectiveScale * ratio;
      const drawX = outW / 2 + offset.x * ratio - drawW / 2;
      const drawY = outH / 2 + offset.y * ratio - drawH / 2;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgRef.current, drawX, drawY, drawW, drawH);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.92));
      if (!blob) throw new Error('Failed to render cropped image.');

      const cleanName = file.name.replace(/\.[^.]+$/, '') + `-${mode}.webp`;
      const croppedFile = new File([blob], cleanName, { type: 'image/webp' });
      const res = await uploadFile(croppedFile);
      onUploaded(res.url);
    } catch (err: any) {
      setError(err.message || 'Failed to crop and upload image.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#10131C] p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h3 className="font-display text-base font-bold text-white">
              {mode === 'avatar' ? 'Adjust Profile Picture' : 'Adjust Profile Banner'}
            </h3>
            <p className="text-xs text-slate-400">Drag to reposition and adjust zoom before saving.</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-300">{error}</div>
        )}

        {isGif && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-xs text-sky-200">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-300 shrink-0" />
              <span>Animated GIF detected! Upload directly to keep animation frames intact.</span>
            </div>
            <button
              type="button"
              disabled={uploading}
              onClick={handleSaveOriginal}
              className="rounded-lg bg-sky-600 px-3 py-1.5 font-medium text-white hover:bg-sky-500 shrink-0"
            >
              {uploading ? 'Uploading...' : 'Keep Animated GIF'}
            </button>
          </div>
        )}

        <div className="flex flex-col items-center gap-4">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={{ width: frameW, height: frameH }}
            className={`relative max-w-full overflow-hidden border-2 border-blue-500/60 bg-[#090B10] select-none touch-none ${
              dragging ? 'cursor-grabbing' : 'cursor-grab'
            } ${mode === 'avatar' ? 'rounded-full' : 'rounded-xl'}`}
          >
            {imgSrc && (
              <img
                ref={imgRef}
                src={imgSrc}
                alt="Crop preview"
                draggable={false}
                onLoad={(e) => {
                  const el = e.currentTarget;
                  setImgSize({ w: el.naturalWidth || 1, h: el.naturalHeight || 1 });
                }}
                style={{
                  width: imgSize.w * effectiveScale,
                  height: imgSize.h * effectiveScale,
                  maxWidth: 'none',
                  transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                }}
                className="pointer-events-none absolute left-1/2 top-1/2 select-none"
              />
            )}
            <div className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-1 rounded bg-black/60 px-2 py-0.5 text-[10px] text-slate-200">
              <Move className="w-3 h-3" /> Drag
            </div>
          </div>

          <div className="flex w-full max-w-sm items-center gap-3">
            <ZoomIn className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => {
                const nextZoom = Number(e.target.value);
                setZoom(nextZoom);
                setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom));
              }}
              className="flex-1 accent-blue-500"
            />
            <span className="font-mono text-xs text-slate-300 w-10 text-right">{zoom.toFixed(1)}x</span>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setOffset({ x: 0, y: 0 });
              }}
              title="Reset crop"
              className="rounded-lg border border-white/10 p-1.5 text-slate-400 hover:text-white"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={handleSaveCropped}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            {uploading ? 'Saving...' : 'Save & Apply'}
          </button>
        </div>
      </div>
    </div>
  );
}
