'use client';

import { useRouter } from 'next/navigation';
import { useNavigationStore } from '@/lib/store';
import { useEffect } from 'react';

export default function DocsPage() {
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
    padding: '2rem',
    marginBottom: '2rem',
    boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
  };

  const headingStyle = {
    fontSize: '2rem',
    fontWeight: 700,
    color: '#00ff41',
    marginBottom: '1rem',
  };

  const sectionHeadingStyle = {
    fontSize: '1.5rem',
    fontWeight: 600,
    color: '#00ff41',
    marginTop: '2rem',
    marginBottom: '1rem',
  };

  const textStyle = {
    fontSize: '1rem',
    color: '#f2f2ff',
    lineHeight: '1.8',
    marginBottom: '1rem',
  };

  const listStyle = {
    fontSize: '1rem',
    color: '#f2f2ff',
    lineHeight: '1.8',
    marginLeft: '1.5rem',
    marginBottom: '0.5rem',
  };

  const codeStyle = {
    background: 'rgba(0, 0, 0, 0.3)',
    padding: '0.25rem 0.5rem',
    borderRadius: '4px',
    fontFamily: 'monospace',
    fontSize: '0.9rem',
    color: '#00ff41',
  };

  return (
    <div
      style={{
        padding: '2rem 2.5rem',
        minHeight: '100%',
        maxWidth: '1000px',
        margin: '0 auto',
        boxSizing: 'border-box',
      }}
    >
      <div style={cardStyle}>
        <h1 style={headingStyle}>ProphecyStack Documentation</h1>
        <p style={textStyle}>
          Welcome to ProphecyStack! This guide will help you understand how to create powerful automations
          that connect your apps and services together.
        </p>

        <h2 style={sectionHeadingStyle}>What is ProphecyStack?</h2>
        <p style={textStyle}>
          ProphecyStack is an AI-powered integration platform that lets you automate workflows across
          any number of systems—SaaS apps, internal APIs, databases, or AI models. Instead of writing
          complex integration code yourself, you describe what you want in natural language, and our
          AI helps you build and deploy it.
        </p>

        <h2 style={sectionHeadingStyle}>Core Concepts</h2>

        <h3 style={{ ...sectionHeadingStyle, fontSize: '1.25rem', marginTop: '1.5rem' }}>
          Prophecies
        </h3>
        <p style={textStyle}>
          A <strong style={{ color: '#00ff41' }}>Prophecy</strong> is an automated workflow that runs
          on a schedule or trigger. Each prophecy consists of multiple steps that execute in sequence
          (or in parallel) to accomplish a goal.
        </p>
        <p style={textStyle}>
          Examples:
        </p>
        <ul style={{ marginLeft: '1.5rem', marginBottom: '1rem' }}>
          <li style={listStyle}>"Every morning, check the weather and suggest what to wear"</li>
          <li style={listStyle}>"When a new order is placed, create an invoice and notify the team"</li>
          <li style={listStyle}>"Summarize today's tech news and send it to my email"</li>
        </ul>

        <h3 style={{ ...sectionHeadingStyle, fontSize: '1.25rem', marginTop: '1.5rem' }}>
          Integrations
        </h3>
        <p style={textStyle}>
          <strong style={{ color: '#00ff41' }}>Integrations</strong> connect ProphecyStack to external
          services like Gmail, Slack, Stripe, Notion, and thousands of others. You can connect multiple
          accounts for the same service (e.g., personal and work Gmail accounts).
        </p>
        <p style={textStyle}>
          To add an integration:
        </p>
        <ol style={{ marginLeft: '1.5rem', marginBottom: '1rem' }}>
          <li style={listStyle}>Go to Settings → Connected Services</li>
          <li style={listStyle}>Click "Add New Service"</li>
          <li style={listStyle}>Enter the service name (e.g., "Gmail", "Slack", "Stripe")</li>
          <li style={listStyle}>Follow the OAuth flow to authorize access</li>
        </ol>
        <p style={textStyle}>
          Our AI automatically discovers the API endpoints and permissions needed for each service.
        </p>

        <h3 style={{ ...sectionHeadingStyle, fontSize: '1.25rem', marginTop: '1.5rem' }}>
          Workspaces
        </h3>
        <p style={textStyle}>
          <strong style={{ color: '#00ff41' }}>Workspaces</strong> help you organize your prophecies
          and integrations. You can have multiple workspaces (e.g., "Personal", "Work", "Side Projects")
          and switch between them easily.
        </p>

        <h2 style={sectionHeadingStyle}>Creating Your First Prophecy</h2>
        <p style={textStyle}>
          The <strong style={{ color: '#00ff41' }}>preferred way</strong> to create prophecies is by
          talking to <strong style={{ color: '#00ff41' }}>The Prophet</strong>—our AI agent that helps
          you build automations. Simply describe what you want to automate in natural language, and
          The Prophet will:
        </p>
        <ul style={{ marginLeft: '1.5rem', marginBottom: '1rem' }}>
          <li style={listStyle}>Understand your requirements and ask clarifying questions</li>
          <li style={listStyle}>Design the workflow steps needed to accomplish your goal</li>
          <li style={listStyle}>Generate the JavaScript/TypeScript code for each step</li>
          <li style={listStyle}>Set up integrations and configure credentials</li>
          <li style={listStyle}>Test and validate the prophecy before deployment</li>
        </ul>
        <p style={textStyle}>
          Once The Prophet creates your prophecy, you can review and manually tweak the code if needed.
          Each step in a prophecy is a code snippet that can:
        </p>
        <ul style={{ marginLeft: '1.5rem', marginBottom: '1rem' }}>
          <li style={listStyle}>Make API calls using <code style={codeStyle}>fetch()</code></li>
          <li style={listStyle}>Access credentials via <code style={codeStyle}>credentials</code> object</li>
          <li style={listStyle}>Use built-in functions like <code style={codeStyle}>sendEmail()</code>, <code style={codeStyle}>callAI()</code>, <code style={codeStyle}>generateImage()</code></li>
          <li style={listStyle}>Pass data between steps using the context</li>
        </ul>
        <p style={textStyle}>
          To get started, open The Prophet from the dashboard and describe what you want to automate.
          For example: "Every morning, check the weather and email me outfit suggestions" or "When a
          new Stripe payment comes in, create a Notion page and post to Slack."
        </p>

        <h2 style={sectionHeadingStyle}>Prophecy Execution</h2>
        <p style={textStyle}>
          Prophecies can run in several ways:
        </p>
        <ul style={{ marginLeft: '1.5rem', marginBottom: '1rem' }}>
          <li style={listStyle}><strong>Scheduled:</strong> Run on a fixed schedule (e.g., daily at 9 AM, every hour)</li>
          <li style={listStyle}><strong>Triggered:</strong> Run when a specific event occurs (e.g., new email, webhook)</li>
          <li style={listStyle}><strong>Manual:</strong> Run on-demand from the dashboard</li>
        </ul>
        <p style={textStyle}>
          When a prophecy runs, you can view the output directly in each step. Each step shows its
          execution status, any output data, errors that occurred, and execution time. Navigate to the
          prophecy detail page to see the results from all steps.
        </p>

        <h2 style={sectionHeadingStyle}>Tips & Best Practices</h2>
        <ul style={{ marginLeft: '1.5rem', marginBottom: '1rem' }}>
          <li style={listStyle}>Test prophecies manually before enabling automatic scheduling</li>
          <li style={listStyle}>Use descriptive names for your prophecies and steps</li>
          <li style={listStyle}>Keep step code simple and focused on one task</li>
          <li style={listStyle}>Handle errors gracefully with try/catch blocks</li>
          <li style={listStyle}>Use the AI assistant to help write integration code</li>
        </ul>

        <h2 style={sectionHeadingStyle}>Need Help?</h2>
        <p style={textStyle}>
          If you have questions or run into issues:
        </p>
        <ul style={{ marginLeft: '1.5rem', marginBottom: '1rem' }}>
          <li style={listStyle}>Check the Settings page for support options</li>
          <li style={listStyle}>Report bugs or request features via the feedback form</li>
          <li style={listStyle}>Email us at <a href="mailto:support@prophecystack.ai" style={{ color: '#00ff41' }}>support@prophecystack.ai</a></li>
        </ul>
      </div>
    </div>
  );
}
