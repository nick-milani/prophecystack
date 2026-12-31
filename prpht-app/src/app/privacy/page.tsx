'use client';

import Link from 'next/link';

export default function PrivacyPage() {
  const sectionStyle = {
    marginBottom: '2.5rem',
  };

  const headingStyle = {
    fontSize: '1.25rem',
    fontWeight: 'bold' as const,
    marginBottom: '1rem',
    color: '#00ff41',
  };

  const paragraphStyle = {
    marginBottom: '1rem',
    color: '#a0a0a0',
  };

  const listStyle = {
    marginLeft: '1.5rem',
    marginBottom: '1rem',
    color: '#a0a0a0',
  };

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
        lineHeight: '1.8',
      }}
    >
      <div style={{ maxWidth: '800px', width: '100%' }}>
        {/* Header */}
        <div
          style={{
            fontSize: '3rem',
            fontWeight: 'bold',
            marginBottom: '1rem',
            textAlign: 'center',
            letterSpacing: '0.1em',
          }}
        >
          &gt; PS
        </div>

        <h1
          style={{
            fontSize: '2rem',
            fontWeight: 'bold',
            marginBottom: '0.5rem',
            textAlign: 'center',
          }}
        >
          Privacy Policy
        </h1>

        <p
          style={{
            textAlign: 'center',
            color: '#666',
            marginBottom: '3rem',
            fontSize: '0.9rem',
          }}
        >
          Last updated: January 8, 2026
        </p>

        {/* Content */}
        <div style={sectionStyle}>
          <h2 style={headingStyle}>1. Introduction</h2>
          <p style={paragraphStyle}>
            prophecystack.ai (&quot;we&quot;, &quot;us&quot;, &quot;our&quot;) is committed to protecting your privacy. 
            This Privacy Policy explains how we collect, use, disclose, and safeguard your information 
            when you use our integration platform service.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>2. Information We Collect</h2>
          
          <h3 style={{ ...headingStyle, fontSize: '1.1rem', marginTop: '1.5rem' }}>Account Information</h3>
          <p style={paragraphStyle}>
            When you create an account, we collect:
          </p>
          <ul style={listStyle}>
            <li>Name and email address</li>
            <li>Password (stored securely using industry-standard hashing)</li>
            <li>Profile picture (if you choose to upload one)</li>
            <li>Organization and workspace names</li>
          </ul>

          <h3 style={{ ...headingStyle, fontSize: '1.1rem', marginTop: '1.5rem' }}>Workflow Data</h3>
          <p style={paragraphStyle}>
            When you use the Service, we store:
          </p>
          <ul style={listStyle}>
            <li>Prophecy configurations (workflows, triggers, steps)</li>
            <li>Code and scripts you write for your automations</li>
            <li>Execution logs and run history</li>
            <li>Integration credentials (encrypted at rest)</li>
          </ul>

          <h3 style={{ ...headingStyle, fontSize: '1.1rem', marginTop: '1.5rem' }}>Usage Data</h3>
          <p style={paragraphStyle}>
            We automatically collect:
          </p>
          <ul style={listStyle}>
            <li>Browser type and version</li>
            <li>Device information</li>
            <li>IP address</li>
            <li>Pages visited and features used</li>
            <li>Time and date of access</li>
          </ul>

          <h3 style={{ ...headingStyle, fontSize: '1.1rem', marginTop: '1.5rem' }}>Third-Party Data</h3>
          <p style={paragraphStyle}>
            When you connect integrations, we may receive:
          </p>
          <ul style={listStyle}>
            <li>OAuth tokens and refresh tokens</li>
            <li>Profile information from connected services (with your authorization)</li>
            <li>Data processed through your workflows from connected applications</li>
          </ul>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>3. How We Use Your Information</h2>
          <p style={paragraphStyle}>
            We use your information to:
          </p>
          <ul style={listStyle}>
            <li>Provide, maintain, and improve the Service</li>
            <li>Execute your workflows and automations</li>
            <li>Send you service-related notifications and updates</li>
            <li>Respond to your support requests</li>
            <li>Detect and prevent fraud, abuse, or security issues</li>
            <li>Comply with legal obligations</li>
            <li>Analyze usage patterns to improve the platform</li>
          </ul>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>4. AI and Machine Learning</h2>
          <p style={paragraphStyle}>
            Our AI-powered features (The Prophet) may process:
          </p>
          <ul style={listStyle}>
            <li>Your natural language prompts and requests</li>
            <li>Workflow descriptions and configurations</li>
            <li>Error messages and debugging context</li>
          </ul>
          <p style={paragraphStyle}>
            We may use anonymized and aggregated data to improve our AI models. Your specific workflow 
            logic and business data are not used to train models without your explicit consent.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>5. Data Sharing and Disclosure</h2>
          <p style={paragraphStyle}>
            We do not sell your personal information. We may share your data with:
          </p>
          <ul style={listStyle}>
            <li><strong>Service Providers:</strong> Third parties that help us operate the Service 
              (hosting, analytics, email delivery)</li>
            <li><strong>Connected Services:</strong> Third-party applications you integrate with, 
              as authorized by you</li>
            <li><strong>Legal Requirements:</strong> When required by law, court order, or to protect 
              our rights and safety</li>
            <li><strong>Business Transfers:</strong> In connection with a merger, acquisition, or 
              sale of assets</li>
          </ul>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>6. Data Security</h2>
          <p style={paragraphStyle}>
            We implement industry-standard security measures including:
          </p>
          <ul style={listStyle}>
            <li>Encryption of data in transit (TLS/SSL) and at rest</li>
            <li>Secure password hashing (bcrypt)</li>
            <li>Encrypted storage of integration credentials</li>
            <li>Regular security audits and monitoring</li>
            <li>Access controls and authentication requirements</li>
          </ul>
          <p style={paragraphStyle}>
            However, no method of transmission or storage is 100% secure. We cannot guarantee absolute security.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>7. Data Retention</h2>
          <p style={paragraphStyle}>
            We retain your data for as long as your account is active or as needed to provide the Service. 
            After account termination:
          </p>
          <ul style={listStyle}>
            <li>Account data is deleted within 30 days</li>
            <li>Workflow execution logs are retained for 90 days</li>
            <li>Backup data may persist for up to 180 days</li>
            <li>Anonymized analytics data may be retained indefinitely</li>
          </ul>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>8. Your Rights</h2>
          <p style={paragraphStyle}>
            Depending on your location, you may have the right to:
          </p>
          <ul style={listStyle}>
            <li><strong>Access:</strong> Request a copy of your personal data</li>
            <li><strong>Correction:</strong> Request correction of inaccurate data</li>
            <li><strong>Deletion:</strong> Request deletion of your data</li>
            <li><strong>Portability:</strong> Request your data in a portable format</li>
            <li><strong>Objection:</strong> Object to certain processing of your data</li>
            <li><strong>Restriction:</strong> Request limited processing of your data</li>
          </ul>
          <p style={paragraphStyle}>
            To exercise these rights, contact us at help@prophecystack.ai.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>9. Cookies and Tracking</h2>
          <p style={paragraphStyle}>
            We use essential cookies to:
          </p>
          <ul style={listStyle}>
            <li>Maintain your authentication session</li>
            <li>Remember your preferences</li>
            <li>Ensure security of the Service</li>
          </ul>
          <p style={paragraphStyle}>
            We may use analytics tools to understand how users interact with the Service. 
            You can control cookie preferences through your browser settings.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>10. Children&apos;s Privacy</h2>
          <p style={paragraphStyle}>
            The Service is not intended for children under 13 years of age. We do not knowingly 
            collect personal information from children under 13. If you believe we have collected 
            such information, please contact us immediately.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>11. International Data Transfers</h2>
          <p style={paragraphStyle}>
            Your data may be processed in the United States or other countries where our service 
            providers are located. We ensure appropriate safeguards are in place for international 
            data transfers.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>12. California Privacy Rights</h2>
          <p style={paragraphStyle}>
            California residents have additional rights under the California Consumer Privacy Act (CCPA):
          </p>
          <ul style={listStyle}>
            <li>Right to know what personal information is collected</li>
            <li>Right to know if personal information is sold or disclosed</li>
            <li>Right to opt-out of the sale of personal information (we do not sell your data)</li>
            <li>Right to non-discrimination for exercising privacy rights</li>
          </ul>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>13. Changes to This Policy</h2>
          <p style={paragraphStyle}>
            We may update this Privacy Policy from time to time. We will notify you of significant 
            changes by email or through the Service. Your continued use of the Service after changes 
            constitutes acceptance of the updated policy.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>14. Contact Us</h2>
          <p style={paragraphStyle}>
            For questions about this Privacy Policy or our data practices, contact us at:
          </p>
          <p style={{ ...paragraphStyle, color: '#00ff41' }}>
            help@prophecystack.ai
          </p>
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
            <Link href="/about" style={{ color: '#666', textDecoration: 'underline' }}>
              About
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

