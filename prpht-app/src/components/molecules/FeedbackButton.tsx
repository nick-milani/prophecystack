'use client';

import { useState } from 'react';
import { apiRequest } from '@/lib/api/client';
import { useAgentStore } from '@/lib/store';

type FeedbackType = 'bug' | 'feature' | 'general';

export const FeedbackButton = () => {
  const currentMode = useAgentStore((state) => state.currentMode);
  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [feedbackType, setFeedbackType] = useState<FeedbackType>('general');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    
    if (!title.trim() || !description.trim()) {
      setError('Please fill in all fields');
      return;
    }

    setIsSubmitting(true);
    try {
      await apiRequest('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          type: feedbackType,
        }),
      });
      setSubmitted(true);
      setTimeout(() => {
        setIsOpen(false);
        setSubmitted(false);
        setTitle('');
        setDescription('');
        setFeedbackType('general');
      }, 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit feedback');
    } finally {
      setIsSubmitting(false);
    }
  };

  const feedbackTypes: { value: FeedbackType; label: string; emoji: string }[] = [
    { value: 'bug', label: 'Bug Report', emoji: '🐛' },
    { value: 'feature', label: 'Feature Request', emoji: '✨' },
    { value: 'general', label: 'General Feedback', emoji: '💬' },
  ];

  // Hide in agent mode - users can tell The Prophet their feedback directly
  if (currentMode === 'agent') {
    return null;
  }

  return (
    <>
      {/* Floating Feedback Button */}
      <button
        onClick={() => setIsOpen(true)}
        className="desktop-only"
        style={{
          position: 'fixed',
          bottom: '20px',
          right: '20px',
          background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
          border: '1px solid rgba(0, 255, 65, 0.3)',
          borderRadius: '50px',
          padding: '10px 16px',
          color: '#00ff41',
          fontSize: '0.85rem',
          fontWeight: 500,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          boxShadow: '0 4px 20px rgba(0, 0, 0, 0.3)',
          transition: 'all 0.2s ease',
          zIndex: 1000,
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.6)';
          e.currentTarget.style.boxShadow = '0 4px 25px rgba(0, 255, 65, 0.2)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.3)';
          e.currentTarget.style.boxShadow = '0 4px 20px rgba(0, 0, 0, 0.3)';
        }}
      >
        <span>💬</span>
        <span>Feedback</span>
      </button>

      {/* Modal Backdrop */}
      {isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            backdropFilter: 'blur(4px)',
            zIndex: 1001,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setIsOpen(false)}
        >
          {/* Modal Content */}
          <div
            style={{
              background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
              border: '1px solid rgba(0, 255, 65, 0.2)',
              borderRadius: '16px',
              padding: '24px',
              width: '100%',
              maxWidth: '480px',
              boxShadow: '0 20px 60px rgba(0, 0, 0, 0.5)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {submitted ? (
              <div style={{ textAlign: 'center', padding: '40px 20px' }}>
                <div style={{ fontSize: '3rem', marginBottom: '16px' }}>✅</div>
                <h3 style={{ color: '#00ff41', margin: 0 }}>Thank you!</h3>
                <p style={{ color: '#888', margin: '8px 0 0 0' }}>Your feedback has been submitted.</p>
              </div>
            ) : (
              <form onSubmit={handleSubmit}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                  <h2 style={{ color: '#fff', margin: 0, fontSize: '1.25rem' }}>
                    Send Feedback
                  </h2>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#666',
                      fontSize: '1.5rem',
                      cursor: 'pointer',
                      padding: '4px',
                      lineHeight: 1,
                    }}
                  >
                    ×
                  </button>
                </div>

                {/* Feedback Type Selector */}
                <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
                  {feedbackTypes.map((type) => (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => setFeedbackType(type.value)}
                      style={{
                        flex: 1,
                        padding: '10px 12px',
                        background: feedbackType === type.value 
                          ? 'rgba(0, 255, 65, 0.15)' 
                          : 'rgba(255, 255, 255, 0.05)',
                        border: feedbackType === type.value 
                          ? '1px solid rgba(0, 255, 65, 0.5)' 
                          : '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '8px',
                        color: feedbackType === type.value ? '#00ff41' : '#888',
                        fontSize: '0.85rem',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                      }}
                    >
                      <span style={{ marginRight: '4px' }}>{type.emoji}</span>
                      {type.label}
                    </button>
                  ))}
                </div>

                {/* Title Input */}
                <input
                  type="text"
                  placeholder="Brief summary..."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: 'rgba(0, 0, 0, 0.3)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '0.95rem',
                    marginBottom: '12px',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                  onFocus={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.5)';
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                  }}
                />

                {/* Description Textarea */}
                <textarea
                  placeholder="Tell us more... What happened? What did you expect?"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={4}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: 'rgba(0, 0, 0, 0.3)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '0.95rem',
                    marginBottom: '16px',
                    outline: 'none',
                    resize: 'vertical',
                    minHeight: '100px',
                    boxSizing: 'border-box',
                    fontFamily: 'inherit',
                  }}
                  onFocus={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.5)';
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                  }}
                />

                {error && (
                  <p style={{ color: '#ff4444', fontSize: '0.85rem', margin: '0 0 12px 0' }}>
                    {error}
                  </p>
                )}

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={{
                    width: '100%',
                    padding: '12px',
                    background: isSubmitting ? '#333' : '#00ff41',
                    border: 'none',
                    borderRadius: '8px',
                    color: isSubmitting ? '#666' : '#000',
                    fontSize: '0.95rem',
                    fontWeight: 600,
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                    transition: 'all 0.2s ease',
                  }}
                >
                  {isSubmitting ? 'Sending...' : 'Send Feedback'}
                </button>

                <p style={{ 
                  color: '#555', 
                  fontSize: '0.75rem', 
                  textAlign: 'center', 
                  margin: '12px 0 0 0' 
                }}>
                  Your feedback helps us improve prophecystack 🙏
                </p>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};

