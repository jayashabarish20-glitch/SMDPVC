import { useCallback, useRef, useState } from 'react';
import { uploadImage } from '../services/mediaUploadApi';

/**
 * Generates a unique idempotency key for a single intentional upload or form
 * submission attempt so duplicate dispatches are deduplicated end-to-end.
 */
export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Builds request headers for JSON admin endpoints with optional idempotency key.
 */
export function buildAdminJsonHeaders(
  token: string | null | undefined,
  idempotencyKey?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (idempotencyKey) {
    headers['X-Idempotency-Key'] = idempotencyKey;
  }
  return headers;
}

/**
 * Synchronous single-flight execution guard combining an instant React ref
 * check with UI disabled state, always released in a `finally` block.
 */
export function useSingleFlight() {
  const inFlightRef = useRef(false);
  const [isLocked, setIsLocked] = useState(false);

  const tryAcquire = useCallback((): boolean => {
    if (inFlightRef.current) {
      return false;
    }
    inFlightRef.current = true;
    setIsLocked(true);
    return true;
  }, []);

  const release = useCallback((): void => {
    inFlightRef.current = false;
    setIsLocked(false);
  }, []);

  const runExclusive = useCallback(
    async (task: () => Promise<void>): Promise<boolean> => {
      if (!tryAcquire()) {
        return false;
      }
      try {
        await task();
        return true;
      } finally {
        release();
      }
    },
    [tryAcquire, release],
  );

  return {
    isLocked,
    inFlightRef,
    tryAcquire,
    release,
    runExclusive,
  };
}

/**
 * Caches the uploaded `mediaId` for the currently selected File within an
 * active form session so that if saving the form fails after a successful
 * Cloudinary upload, retrying Save reuses the existing media_id instead of
 * uploading the same file to Cloudinary again.
 */
export function useUploadOnceCache() {
  const uploadedRef = useRef<{ file: File; mediaId: string } | null>(null);
  const uploadKeyRef = useRef<{ file: File; key: string } | null>(null);
  const saveKeyRef = useRef<string | null>(null);
  const uploadingFileRef = useRef(false);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);

  const uploadOnce = useCallback(
    async (
      file: File,
      altText: string = '',
      customUploader?: (file: File, altText: string, idempotencyKey: string) => Promise<string>,
    ): Promise<string> => {
      if (uploadedRef.current && uploadedRef.current.file === file) {
        return uploadedRef.current.mediaId;
      }
      if (uploadingFileRef.current) {
        throw new Error('An upload is already in progress.');
      }

      if (!uploadKeyRef.current || uploadKeyRef.current.file !== file) {
        uploadKeyRef.current = { file, key: createIdempotencyKey() };
      }

      uploadingFileRef.current = true;
      setIsUploadingMedia(true);
      try {
        const mediaId = customUploader
          ? await customUploader(file, altText, uploadKeyRef.current.key)
          : (await uploadImage(file, altText, uploadKeyRef.current.key)).id;
        uploadedRef.current = { file, mediaId };
        return mediaId;
      } catch (err) {
        // Clear upload key on failure so the user can retry uploading.
        uploadKeyRef.current = null;
        throw err;
      } finally {
        uploadingFileRef.current = false;
        setIsUploadingMedia(false);
      }
    },
    [],
  );

  const getSaveKey = useCallback((): string => {
    if (!saveKeyRef.current) {
      saveKeyRef.current = createIdempotencyKey();
    }
    return saveKeyRef.current;
  }, []);

  const resetSaveKey = useCallback((): void => {
    saveKeyRef.current = null;
  }, []);

  const invalidateFile = useCallback((): void => {
    uploadedRef.current = null;
    uploadKeyRef.current = null;
  }, []);

  const resetAll = useCallback((): void => {
    uploadedRef.current = null;
    uploadKeyRef.current = null;
    saveKeyRef.current = null;
  }, []);

  return {
    isUploadingMedia,
    uploadingFileRef,
    uploadOnce,
    getSaveKey,
    resetSaveKey,
    invalidateFile,
    resetAll,
  };
}
