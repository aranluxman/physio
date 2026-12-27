'use client';

import { useRef, useState, type ReactNode } from 'react';
import { photoToDataUrl } from '@/lib/image';
import { errorMessage } from '@/lib/errors';
import { CloseIcon } from './icons';

export const MAX_PHOTOS = 3;

/** Photos as data URLs, plus the hidden input that opens the camera or library. */
export function usePhotos() {
  const input = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setReading(true);
    setError(null);
    try {
      const room = MAX_PHOTOS - photos.length;
      const next: string[] = [];
      for (const file of Array.from(files).slice(0, room)) next.push(await photoToDataUrl(file));
      setPhotos((prev) => [...prev, ...next].slice(0, MAX_PHOTOS));
      if (files.length > room) setError(`Up to ${MAX_PHOTOS} photos at a time. We kept the first ones.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setReading(false);
      // So picking the same photo again still counts as a change.
      if (input.current) input.current.value = '';
    }
  };

  const field = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      multiple
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(e) => void add(e.target.files)}
    />
  );

  return {
    photos,
    reading,
    error,
    field,
    open: () => input.current?.click(),
    clear: () => setPhotos([]),
    remove: (i: number) => setPhotos((prev) => prev.filter((_, j) => j !== i)),
    full: photos.length >= MAX_PHOTOS,
  };
}

export function PhotoStrip({ photos, onRemove, children }: { photos: string[]; onRemove: (i: number) => void; children?: ReactNode }) {
  if (photos.length === 0 && !children) return null;
  return (
    <div className="flex flex-wrap gap-3.5 pt-2">
      {photos.map((src, i) => (
        <span key={i} className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={`Photo ${i + 1}`} className="h-20 w-20 rounded-xl object-cover ring-1 ring-line" />
          <button
            type="button"
            aria-label={`Remove photo ${i + 1}`}
            onClick={() => onRemove(i)}
            className="focus-ring absolute -right-2.5 -top-2.5 flex h-9 w-9 items-center justify-center rounded-full"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-canvas">
              <CloseIcon className="h-3 w-3" strokeWidth={3} />
            </span>
          </button>
        </span>
      ))}
      {children}
    </div>
  );
}
