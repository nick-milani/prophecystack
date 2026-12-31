'use client';

import { useState, useCallback, useRef } from 'react';
import Cropper, { Area } from 'react-easy-crop';
import { Button } from '@/components/atoms';
import { invalidateUserAvatarCache } from '@/components/molecules/UserAvatar';
import toast from 'react-hot-toast';

interface ProfilePictureUploadProps {
  currentUrl?: string | null;
  onUploadComplete?: (url: string) => void;
  onRemove?: () => void;
}

// Helper function to create a cropped image
const createCroppedImage = async (
  imageSrc: string,
  pixelCrop: Area,
  outputSize: number = 256
): Promise<Blob> => {
  const image = new Image();
  image.src = imageSrc;
  await new Promise((resolve) => (image.onload = resolve));

  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Could not get canvas context');
  }

  // Draw the cropped image
  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    outputSize,
    outputSize
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to create blob'));
        }
      },
      'image/jpeg',
      0.9
    );
  });
};

export function ProfilePictureUpload({ currentUrl, onUploadComplete, onRemove }: ProfilePictureUploadProps) {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [showCropper, setShowCropper] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const onCropComplete = useCallback((_: Area, croppedAreaPixels: Area) => {
    setCroppedAreaPixels(croppedAreaPixels);
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      
      // Validate file
      if (!file.type.startsWith('image/')) {
        toast.error('Please select an image file');
        return;
      }
      
      if (file.size > 10 * 1024 * 1024) {
        toast.error('Image must be less than 10MB');
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        setImageSrc(reader.result as string);
        setShowCropper(true);
        setCrop({ x: 0, y: 0 });
        setZoom(1);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleUpload = async () => {
    if (!imageSrc || !croppedAreaPixels) {
      toast.error('Please select an image');
      return;
    }

    setIsUploading(true);
    try {
      // Create cropped image blob
      const croppedBlob = await createCroppedImage(imageSrc, croppedAreaPixels);
      
      // Upload to server
      const formData = new FormData();
      formData.append('file', croppedBlob, 'profile.jpg');

      const response = await fetch('/api/user/profile-picture', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Upload failed');
      }

      const { url } = await response.json();
      
      toast.success('Profile picture updated!');
      invalidateUserAvatarCache(); // Refresh avatar everywhere
      setShowCropper(false);
      setImageSrc(null);
      onUploadComplete?.(url);
    } catch (error: any) {
      toast.error(error.message || 'Failed to upload profile picture');
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemove = async () => {
    if (!confirm('Remove your profile picture?')) return;

    setIsUploading(true);
    try {
      const response = await fetch('/api/user/profile-picture', {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error('Failed to remove');
      }

      toast.success('Profile picture removed');
      invalidateUserAvatarCache(); // Refresh avatar everywhere
      onRemove?.();
    } catch (error) {
      toast.error('Failed to remove profile picture');
    } finally {
      setIsUploading(false);
    }
  };

  const cancelCrop = () => {
    setShowCropper(false);
    setImageSrc(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Current picture / placeholder */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
        <div
          style={{
            width: '80px',
            height: '80px',
            borderRadius: '50%',
            background: currentUrl 
              ? `url(${currentUrl}) center/cover no-repeat` 
              : 'linear-gradient(135deg, rgba(0,255,65,0.2) 0%, rgba(0,255,65,0.05) 100%)',
            border: '2px solid rgba(0,255,65,0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '2rem',
            color: 'rgba(0,255,65,0.6)',
            overflow: 'hidden',
          }}
        >
          {!currentUrl && '👤'}
        </div>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelect}
            style={{ display: 'none' }}
            id="profile-picture-input"
          />
          <label 
            htmlFor="profile-picture-input"
            style={{
              display: 'inline-block',
              background: 'transparent',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              color: '#9a9ab5',
              padding: '0.6rem 1.25rem',
              borderRadius: '8px',
              cursor: 'pointer',
              fontSize: '0.875rem',
              fontWeight: 500,
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.4)';
              e.currentTarget.style.color = '#00ff41';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
              e.currentTarget.style.color = '#9a9ab5';
            }}
          >
            {currentUrl ? 'Change Picture' : 'Upload Picture'}
          </label>
          {currentUrl && (
            <Button
              variant="ghost"
              onClick={handleRemove}
              disabled={isUploading}
              style={{
                border: '1px solid rgba(255,68,68,0.3)',
                color: '#ff6666',
                padding: '0.5rem 1rem',
                fontSize: '0.85rem',
              }}
            >
              Remove
            </Button>
          )}
        </div>
      </div>

      {/* Cropper Modal */}
      {showCropper && imageSrc && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.9)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
          onClick={(e) => e.target === e.currentTarget && cancelCrop()}
        >
          <div
            style={{
              background: '#0a0a10',
              border: '1px solid rgba(0,255,65,0.3)',
              borderRadius: '16px',
              padding: '1.5rem',
              maxWidth: '500px',
              width: '100%',
            }}
          >
            <h3 style={{ color: '#f2f2ff', margin: '0 0 1rem 0', fontSize: '1.25rem' }}>
              Crop Your Photo
            </h3>
            
            {/* Cropper container */}
            <div
              style={{
                position: 'relative',
                width: '100%',
                height: '300px',
                background: '#050505',
                borderRadius: '12px',
                overflow: 'hidden',
                marginBottom: '1rem',
              }}
            >
              <Cropper
                image={imageSrc}
                crop={crop}
                zoom={zoom}
                aspect={1}
                cropShape="round"
                showGrid={false}
                onCropChange={setCrop}
                onCropComplete={onCropComplete}
                onZoomChange={setZoom}
                style={{
                  containerStyle: {
                    borderRadius: '12px',
                  },
                }}
              />
            </div>

            {/* Zoom control */}
            <div style={{ marginBottom: '1.5rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '1rem', color: '#9a9ab5', fontSize: '0.9rem' }}>
                <span>Zoom</span>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.1}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  style={{
                    flex: 1,
                    accentColor: '#00ff41',
                  }}
                />
              </label>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <Button
                variant="ghost"
                onClick={cancelCrop}
                disabled={isUploading}
                style={{
                  border: '1px solid rgba(255,255,255,0.15)',
                  color: '#f2f2ff',
                  padding: '0.6rem 1.25rem',
                }}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleUpload}
                disabled={isUploading}
                style={{
                  background: '#00ff41',
                  color: '#050505',
                  padding: '0.6rem 1.5rem',
                  fontWeight: 600,
                }}
              >
                {isUploading ? 'Uploading...' : 'Save'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

