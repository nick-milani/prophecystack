'use client';

import Link from 'next/link';

export default function AboutPage() {
  return (
    <div
        style={{
          minHeight: '100vh',
          background: '#000000',
          color: '#00ff41',
          fontFamily: '"Courier New", "Monaco", "Menlo", monospace',
          padding: '4rem 2rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          lineHeight: '1.8',
        }}
      >
      <div style={{ maxWidth: '800px', width: '100%' }}>
        {/* PS Stylized Text */}
        <div
          style={{
            fontSize: '3rem',
            fontWeight: 'bold',
            marginBottom: '4rem',
            textAlign: 'center',
            letterSpacing: '0.1em',
          }}
        >
          &gt; PS
        </div>

        {/* Main Content */}
        <div style={{ fontSize: '1rem', marginBottom: '3rem' }}>
          <p style={{ marginBottom: '1.5rem' }}>
            <strong>prophecystack</strong> is the integration fabric for your apps.
          </p>

          <p style={{ marginBottom: '1.5rem' }}>
            Connect your applications to each other and to external services through
            a unified, code-first platform. Define integrations as prophecies—
            composable programs that transform, route, and orchestrate data between
            any systems.
          </p>

          <p style={{ marginBottom: '1.5rem' }}>
            Write steps in JavaScript, Python, or any language. Test locally. Deploy
            instantly. Monitor execution. Iterate fast.
          </p>

          <p style={{ marginBottom: '1.5rem' }}>
            Built for developers who want to integrate without the complexity of
            managing webhooks, queues, or infrastructure. Just code your logic and
            let prophecystack handle the rest.
          </p>

          <p style={{ marginBottom: '2rem', color: '#ffba0a' }}>
            <strong>Currently in alpha.</strong> Core features are functional, but
            expect rapid iteration and occasional rough edges.
          </p>

          {/* YouTube Video Embed */}
          <div style={{ textAlign: 'center', marginTop: '3rem', marginBottom: '3rem' }}>
            <div
              style={{
                position: 'relative',
                paddingBottom: '56.25%', // 16:9 aspect ratio
                height: 0,
                overflow: 'hidden',
                maxWidth: '100%',
                background: '#000',
                border: '1px solid rgba(0, 255, 65, 0.3)',
                borderRadius: '8px',
              }}
            >
              <iframe
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: '100%',
                }}
                src="https://www.youtube.com/embed/tudPejAm2rA"
                title="prophecystack Demo"
                frameBorder="0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            marginTop: '4rem',
            paddingTop: '2rem',
            borderTop: '1px solid rgba(0, 255, 65, 0.2)',
            fontSize: '0.85rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', gap: '2rem', color: '#666' }}>
            <Link href="/terms" style={{ color: '#666', textDecoration: 'underline' }}>
              Terms of Service
            </Link>
            <Link href="/privacy" style={{ color: '#666', textDecoration: 'underline' }}>
              Privacy Policy
            </Link>
          </div>
          <p style={{ color: '#666' }}>© 2026 prophecystack.ai. All rights reserved.</p>
          <Link
            href="/"
            style={{
              color: '#00ff41',
              textDecoration: 'underline',
              fontSize: '0.9rem',
              border: '1px solid #00ff41',
              padding: '0.75rem 1.5rem',
              display: 'inline-block',
              transition: 'background 0.2s',
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(0, 255, 65, 0.1)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent';
            }}
          >
            Back to Login →
          </Link>
        </div>
      </div>
    </div>
  );
}

