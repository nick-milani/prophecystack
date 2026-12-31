'use client';

import { useRouter } from 'next/navigation';
import { useNavigationStore } from '@/lib/store';
import { useEffect } from 'react';

export default function MobileDocsPage() {
  const router = useRouter();
  const { setCurrentView, setBreadcrumbs } = useNavigationStore();

  useEffect(() => {
    setCurrentView('docs');
    setBreadcrumbs([{ label: 'Documentation' }]);
  }, [setCurrentView, setBreadcrumbs]);

  const cardStyle = {
    background: 'rgba(31, 41, 55, 0.95)',
    border: '1px solid rgba(0, 255, 65, 0.3)',
    borderRadius: '16px',
    padding: '1.5rem',
    marginBottom: '1.5rem',
    boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
  };

  const headingStyle = {
    fontSize: '1.75rem',
    fontWeight: 700,
    color: '#00ff41',
    marginBottom: '1rem',
  };

  const sectionHeadingStyle = {
    fontSize: '1.25rem',
    fontWeight: 600,
    color: '#00ff41',
    marginTop: '1.5rem',
    marginBottom: '0.75rem',
  };

  const textStyle = {
    fontSize: '0.95rem',
    color: '#f2f2ff',
    lineHeight: '1.7',
    marginBottom: '0.75rem',
  };

  const listStyle = {
    fontSize: '0.95rem',
    color: '#f2f2ff',
    lineHeight: '1.7',
    marginLeft: '1rem',
    marginBottom: '0.5rem',
  };

  const codeStyle = {
    background: 'rgba(0, 0, 0, 0.3)',
    padding: '0.2rem 0.4rem',
    borderRadius: '4px',
    fontFamily: 'monospace',
    fontSize: '0.85rem',
    color: '#00ff41',
  };

  return (
    <div
      style={{
        padding: '1rem',
        minHeight: '100%',
        boxSizing: 'border-box',
      }}
    >
      <div style={cardStyle}>
        <h1 style={headingStyle}>ProphecyStack Mobile Guide</h1>
        <p style={textStyle}>
          Learn how to use ProphecyStack on your mobile device to automate your life on the go.
        </p>

        <h2 style={sectionHeadingStyle}>Getting Started</h2>
        <p style={textStyle}>
          ProphecyStack mobile lets you create, manage, and monitor automations from your phone.
          The mobile app syncs with your desktop account, so you can access everything anywhere.
        </p>

        <h2 style={sectionHeadingStyle}>Key Features</h2>

        <h3 style={{ ...sectionHeadingStyle, fontSize: '1.1rem', marginTop: '1.25rem' }}>
          Home Screen
        </h3>
        <p style={textStyle}>
          Your home screen shows all your active prophecies, sorted by most recent activity.
          Tap any prophecy to see its details and recent runs.
        </p>
        <ul style={{ marginLeft: '1rem', marginBottom: '0.75rem' }}>
          <li style={listStyle}>Tap the prophecy icon/name to view details</li>
          <li style={listStyle}>Tap the latest run content to see full results</li>
          <li style={listStyle}>Use the share button to share prophecy runs on social media</li>
        </ul>

        <h3 style={{ ...sectionHeadingStyle, fontSize: '1.1rem', marginTop: '1.25rem' }}>
          Creating Prophecies
        </h3>
        <p style={textStyle}>
          Tap the "+" button to create a new prophecy. You can:
        </p>
        <ul style={{ marginLeft: '1rem', marginBottom: '0.75rem' }}>
          <li style={listStyle}>Browse templates by category</li>
          <li style={listStyle}>Search for specific use cases</li>
          <li style={listStyle}>Follow the wizard to configure your prophecy</li>
        </ul>
        <p style={textStyle}>
          Templates guide you through setting up integrations and variables step-by-step.
          For prompts with options (time, frequency, count), you can always enter a custom value.
        </p>

        <h3 style={{ ...sectionHeadingStyle, fontSize: '1.1rem', marginTop: '1.25rem' }}>
          Social Features
        </h3>
        <p style={textStyle}>
          The Social tab lets you:
        </p>
        <ul style={{ marginLeft: '1rem', marginBottom: '0.75rem' }}>
          <li style={listStyle}><strong>Messages:</strong> Send and receive direct messages with other users</li>
          <li style={listStyle}><strong>Share Prophecies:</strong> Share your prophecies with friends</li>
          <li style={listStyle}><strong>Accept Shared Prophecies:</strong> Add prophecies shared with you to your profile</li>
          <li style={listStyle}><strong>Profiles:</strong> Discover popular users and search for people</li>
        </ul>

        <h3 style={{ ...sectionHeadingStyle, fontSize: '1.1rem', marginTop: '1.25rem' }}>
          Sharing Prophecy Runs
        </h3>
        <p style={textStyle}>
          Share your prophecy results on social media:
        </p>
        <ol style={{ marginLeft: '1rem', marginBottom: '0.75rem' }}>
          <li style={listStyle}>Go to a prophecy's detail page or home screen</li>
          <li style={listStyle}>Tap the share button on any run card</li>
          <li style={listStyle}>Wait for the image to generate (shows a loading indicator)</li>
          <li style={listStyle}>Choose where to share (Instagram, Facebook, Twitter, etc.)</li>
        </ol>
        <p style={textStyle}>
          The shareable image is optimized for Instagram Stories (9:16 aspect ratio) and includes
          your prophecy name, icon, and results with ProphecyStack branding.
        </p>

        <h2 style={sectionHeadingStyle}>Settings</h2>
        <p style={textStyle}>
          Access settings from the bottom tab bar:
        </p>
        <ul style={{ marginLeft: '1rem', marginBottom: '0.75rem' }}>
          <li style={listStyle}><strong>Account:</strong> Manage profile picture, username, password</li>
          <li style={listStyle}><strong>Connected Services:</strong> Add and manage integrations</li>
          <li style={listStyle}><strong>Privacy:</strong> Control profile visibility and messaging preferences</li>
          <li style={listStyle}><strong>Help & Support:</strong> Get help, report bugs, request features</li>
        </ul>

        <h2 style={sectionHeadingStyle}>Tips for Mobile</h2>
        <ul style={{ marginLeft: '1rem', marginBottom: '0.75rem' }}>
          <li style={listStyle}>Use templates for quick setup on mobile</li>
          <li style={listStyle}>Check prophecy runs from anywhere</li>
          <li style={listStyle}>Share interesting results directly to social media</li>
          <li style={listStyle}>Accept shared prophecies from friends easily</li>
          <li style={listStyle}>Switch between workspaces if you have multiple</li>
        </ul>

        <h2 style={sectionHeadingStyle}>Need Help?</h2>
        <p style={textStyle}>
          For support on mobile:
        </p>
        <ul style={{ marginLeft: '1rem', marginBottom: '0.75rem' }}>
          <li style={listStyle}>Go to Settings → Help & Support</li>
          <li style={listStyle}>Tap "Documentation" to view this guide</li>
          <li style={listStyle}>Use the feedback options to report issues</li>
          <li style={listStyle}>Email <a href="mailto:support@prophecystack.ai" style={{ color: '#00ff41' }}>support@prophecystack.ai</a></li>
        </ul>
      </div>
    </div>
  );
}
