/**
 * Root TaskMeister API endpoint
 * 
 * This handles the root path: /api/demo/taskmeister
 * (The catch-all route [...path] doesn't match the root)
 */

import { NextRequest, NextResponse } from 'next/server';

// Runtime configuration
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return NextResponse.json({
    name: 'TaskMeister API',
    version: '1.0.0',
    status: 'operational',
    baseUrl: '/api/demo/taskmeister',
    endpoints: [
      'POST /users - Create new user',
      'GET /users/:id - Get user details',
      'GET /users - List all users',
      'POST /projects - Create project',
      'GET /projects/:id - Get project details',
      'GET /projects - List all projects',
      'GET /projects/:id/tasks - List project tasks',
      'POST /tasks - Create task',
      'GET /tasks/:id - Get task details',
      'GET /tasks - List all tasks',
      'PUT /tasks/:id - Update task status',
      'POST /webhooks - Register webhook',
      'GET /webhooks/:id - Get webhook details',
      'GET /webhooks - List all webhooks',
    ],
  });
}

export async function POST(request: NextRequest) {
  return NextResponse.json({ error: 'Method not allowed. Use specific endpoints like /users, /projects, etc.' }, { status: 405 });
}

export async function PUT(request: NextRequest) {
  return NextResponse.json({ error: 'Method not allowed. Use specific endpoints like /tasks/:id, etc.' }, { status: 405 });
}

export async function PATCH(request: NextRequest) {
  return NextResponse.json({ error: 'Method not allowed. Use specific endpoints like /tasks/:id, etc.' }, { status: 405 });
}

export async function DELETE(request: NextRequest) {
  return NextResponse.json({ error: 'Method not allowed. Use specific endpoints like /tasks/:id, etc.' }, { status: 405 });
}

