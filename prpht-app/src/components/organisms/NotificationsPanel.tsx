'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest } from '@/lib/api/client';

interface NotificationData {
  prophecyId?: string;
  runId?: string;
  [key: string]: unknown;
}

interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
  data?: NotificationData;
}

interface NotificationsPanelProps {
  onClose: () => void;
}

export const NotificationsPanel = ({ onClose }: NotificationsPanelProps) => {
  const router = useRouter();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadNotifications = async () => {
      try {
        const data = await apiRequest<{ notifications: Notification[] }>('/api/notifications');
        setNotifications(data.notifications);
        // Mark as read immediately when opening panel
        // Fire and forget
        apiRequest('/api/notifications', { method: 'PATCH' }).catch(console.error);
      } catch (error) {
        console.error('Failed to load notifications:', error);
      } finally {
        setIsLoading(false);
      }
    };
    loadNotifications();
  }, []);

  const handleNotificationClick = (notification: Notification) => {
    const runId = notification.data?.runId;
    const prophecyId = notification.data?.prophecyId;
    
    if (runId) {
      // If runId is available, navigate to monitoring page with runId query param
      onClose();
      router.push(`/monitoring?runId=${runId}`);
    } else if (prophecyId) {
      // Fallback to prophecy history page if only prophecyId is available
      onClose();
      router.push(`/prophecies/${prophecyId}/history`);
    }
  };

  return (
    <>
      <div 
        className="fixed inset-0 z-[9999]" 
        onClick={onClose}
        style={{ background: 'rgba(0,0,0,0.5)' }}
      />
      <div
        className="notifications-panel fixed md:absolute right-0 left-0 md:left-auto bottom-0 md:bottom-auto z-[10000]"
        style={{
          top: 'auto',
          width: '100%',
          maxHeight: '70vh',
          background: '#0a0a0f',
          border: '1px solid rgba(0,255,65,0.4)',
          borderRadius: '16px 16px 0 0',
          boxShadow: '0 -8px 24px rgba(0,0,0,0.8)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <style jsx global>{`
          @media (min-width: 768px) {
            .notifications-panel {
              position: absolute !important;
              top: calc(100% + 8px) !important;
              bottom: auto !important;
              left: auto !important;
              width: 320px !important;
              max-width: 320px !important;
              border-radius: 8px !important;
              box-shadow: 0 8px 24px rgba(0,0,0,0.8) !important;
            }
          }
        `}</style>
        {/* Mobile handle bar */}
        <div className="md:hidden" style={{ 
          display: 'flex', 
          justifyContent: 'center', 
          padding: '8px',
        }}>
          <div style={{ 
            width: '40px', 
            height: '4px', 
            background: 'rgba(255,255,255,0.2)', 
            borderRadius: '2px' 
          }} />
        </div>
        <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid rgba(255,255,255,0.1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ color: '#f2f2ff', fontWeight: 600 }}>Notifications</span>
          <button 
            onClick={onClose}
            className="md:hidden"
            style={{ 
              background: 'transparent', 
              border: 'none', 
              color: '#6b6b80', 
              fontSize: '1.5rem',
              cursor: 'pointer',
              padding: '0 4px',
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>
        
        <div style={{ overflowY: 'auto', flex: 1 }}>
          {isLoading ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#6b6b80' }}>Loading...</div>
          ) : notifications.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#6b6b80' }}>
              No notifications yet
            </div>
          ) : (
            notifications.map((n) => {
              const isClickable = !!n.data?.prophecyId;
              return (
                <div
                  key={n.id}
                  onClick={() => isClickable && handleNotificationClick(n)}
                  style={{
                    padding: '0.75rem 1rem',
                    borderBottom: '1px solid rgba(255,255,255,0.05)',
                    background: n.isRead ? 'transparent' : 'rgba(0,255,65,0.05)',
                    cursor: isClickable ? 'pointer' : 'default',
                    transition: 'background 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    if (isClickable) e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = n.isRead ? 'transparent' : 'rgba(0,255,65,0.05)';
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                    <span style={{ color: '#f2f2ff', fontSize: '0.9rem', fontWeight: 500 }}>{n.title}</span>
                    <span style={{ color: '#6b6b80', fontSize: '0.75rem' }}>
                      {new Date(n.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p style={{ color: '#9a9ab5', fontSize: '0.85rem', margin: 0, lineHeight: 1.4 }}>
                    {n.message}
                  </p>
                  {isClickable && (
                    <div style={{ marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <span style={{ color: '#00ff41', fontSize: '0.75rem' }}>View run details →</span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </>
  );
};
