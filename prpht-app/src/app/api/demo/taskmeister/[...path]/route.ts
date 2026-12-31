/**
 * Mock TaskMeister API for Demo
 * 
 * This is a fake API endpoint that simulates TaskMeister's API for demo purposes.
 * It's accessible at: https://[your-domain]/api/demo/taskmeister/*
 * 
 * For the demo, use: https://api.taskmeister.io (which should proxy to this endpoint)
 * Or directly: https://prophecystack.ai/api/demo/taskmeister/*
 */

import { NextRequest, NextResponse } from 'next/server';

// Runtime configuration for API routes
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// In-memory mock database (resets on server restart)
const mockDb = {
  users: new Map<string, any>(),
  projects: new Map<string, any>(),
  tasks: new Map<string, any>(),
  webhooks: new Map<string, any>(),
};

// Initialize with some demo data
if (mockDb.users.size === 0) {
  const demoUser = {
    id: 'user_123',
    email: 'demo@taskmeister.io',
    name: 'Demo User',
    createdAt: new Date().toISOString(),
  };
  mockDb.users.set('user_123', demoUser);
  
  const demoProject = {
    id: 'proj_456',
    name: 'Demo Project',
    userId: 'user_123',
    createdAt: new Date().toISOString(),
  };
  mockDb.projects.set('proj_456', demoProject);
}

// Helper to generate IDs
function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

// Helper to parse path
function parsePath(path: string[]): { resource: string; id?: string; subResource?: string } {
  if (path.length === 0) return { resource: '' };
  if (path.length === 1) return { resource: path[0] };
  if (path.length === 2) {
    // Could be /users/:id or /projects/:id
    return { resource: path[0], id: path[1] };
  }
  if (path.length === 3) {
    // /projects/:id/tasks
    return { resource: path[0], id: path[1], subResource: path[2] };
  }
  return { resource: path[0], id: path[1] };
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const parsed = parsePath(path);
  
  try {
    // GET /users/:id
    if (parsed.resource === 'users' && parsed.id) {
      const user = mockDb.users.get(parsed.id);
      if (!user) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }
      return NextResponse.json(user);
    }
    
    // GET /users
    if (parsed.resource === 'users') {
      return NextResponse.json({
        users: Array.from(mockDb.users.values()),
        total: mockDb.users.size,
      });
    }
    
    // GET /projects/:id
    if (parsed.resource === 'projects' && parsed.id) {
      const project = mockDb.projects.get(parsed.id);
      if (!project) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }
      return NextResponse.json(project);
    }
    
    // GET /projects/:id/tasks
    if (parsed.resource === 'projects' && parsed.id && parsed.subResource === 'tasks') {
      const projectTasks = Array.from(mockDb.tasks.values()).filter(
        (task) => task.projectId === parsed.id
      );
      return NextResponse.json({
        tasks: projectTasks,
        total: projectTasks.length,
      });
    }
    
    // GET /projects
    if (parsed.resource === 'projects') {
      return NextResponse.json({
        projects: Array.from(mockDb.projects.values()),
        total: mockDb.projects.size,
      });
    }
    
    // GET /tasks/:id
    if (parsed.resource === 'tasks' && parsed.id) {
      const task = mockDb.tasks.get(parsed.id);
      if (!task) {
        return NextResponse.json({ error: 'Task not found' }, { status: 404 });
      }
      return NextResponse.json(task);
    }
    
    // GET /tasks
    if (parsed.resource === 'tasks') {
      return NextResponse.json({
        tasks: Array.from(mockDb.tasks.values()),
        total: mockDb.tasks.size,
      });
    }
    
    // GET /webhooks/:id
    if (parsed.resource === 'webhooks' && parsed.id) {
      const webhook = mockDb.webhooks.get(parsed.id);
      if (!webhook) {
        return NextResponse.json({ error: 'Webhook not found' }, { status: 404 });
      }
      return NextResponse.json(webhook);
    }
    
    // GET /webhooks
    if (parsed.resource === 'webhooks') {
      return NextResponse.json({
        webhooks: Array.from(mockDb.webhooks.values()),
        total: mockDb.webhooks.size,
      });
    }
    
    // Health check / root
    if (parsed.resource === '' || !parsed.resource) {
      return NextResponse.json({
        name: 'TaskMeister API',
        version: '1.0.0',
        status: 'operational',
        endpoints: [
          'POST /users - Create new user',
          'GET /users/:id - Get user details',
          'POST /projects - Create project',
          'GET /projects/:id/tasks - List project tasks',
          'POST /tasks - Create task',
          'PUT /tasks/:id - Update task status',
          'POST /webhooks - Register webhook',
        ],
      });
    }
    
    return NextResponse.json({ error: 'Endpoint not found' }, { status: 404 });
  } catch (error) {
    console.error('TaskMeister API error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const parsed = parsePath(path);
  const body = await request.json().catch(() => ({}));
  
  try {
    // POST /users
    if (parsed.resource === 'users') {
      const user = {
        id: generateId('user'),
        email: body.email || `user${Date.now()}@example.com`,
        name: body.name || 'New User',
        createdAt: new Date().toISOString(),
      };
      mockDb.users.set(user.id, user);
      return NextResponse.json(user, { status: 201 });
    }
    
    // POST /projects
    if (parsed.resource === 'projects') {
      const project = {
        id: generateId('proj'),
        name: body.name || 'New Project',
        userId: body.userId || 'user_123',
        description: body.description || '',
        createdAt: new Date().toISOString(),
      };
      mockDb.projects.set(project.id, project);
      return NextResponse.json(project, { status: 201 });
    }
    
    // POST /tasks
    if (parsed.resource === 'tasks') {
      const task = {
        id: generateId('task'),
        title: body.title || 'New Task',
        description: body.description || '',
        projectId: body.projectId || 'proj_456',
        status: body.status || 'todo',
        dueDate: body.dueDate || null,
        createdAt: new Date().toISOString(),
      };
      mockDb.tasks.set(task.id, task);
      return NextResponse.json(task, { status: 201 });
    }
    
    // POST /webhooks
    if (parsed.resource === 'webhooks') {
      const webhook = {
        id: generateId('webhook'),
        url: body.url,
        events: body.events || ['user.created', 'task.completed'],
        secret: body.secret || generateId('secret'),
        createdAt: new Date().toISOString(),
      };
      mockDb.webhooks.set(webhook.id, webhook);
      return NextResponse.json(webhook, { status: 201 });
    }
    
    return NextResponse.json({ error: 'Endpoint not found' }, { status: 404 });
  } catch (error) {
    console.error('TaskMeister API error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const parsed = parsePath(path);
  const body = await request.json().catch(() => ({}));
  
  try {
    // PUT /tasks/:id
    if (parsed.resource === 'tasks' && parsed.id) {
      const task = mockDb.tasks.get(parsed.id);
      if (!task) {
        return NextResponse.json({ error: 'Task not found' }, { status: 404 });
      }
      
      const updated = {
        ...task,
        ...body,
        updatedAt: new Date().toISOString(),
      };
      mockDb.tasks.set(parsed.id, updated);
      return NextResponse.json(updated);
    }
    
    // PUT /users/:id
    if (parsed.resource === 'users' && parsed.id) {
      const user = mockDb.users.get(parsed.id);
      if (!user) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }
      
      const updated = {
        ...user,
        ...body,
        updatedAt: new Date().toISOString(),
      };
      mockDb.users.set(parsed.id, updated);
      return NextResponse.json(updated);
    }
    
    return NextResponse.json({ error: 'Endpoint not found' }, { status: 404 });
  } catch (error) {
    console.error('TaskMeister API error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  // Same as PUT for this mock
  return PUT(request, { params });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const parsed = parsePath(path);
  
  try {
    if (parsed.resource === 'tasks' && parsed.id) {
      const deleted = mockDb.tasks.delete(parsed.id);
      return NextResponse.json({ deleted: deleted }, { status: deleted ? 200 : 404 });
    }
    
    if (parsed.resource === 'users' && parsed.id) {
      const deleted = mockDb.users.delete(parsed.id);
      return NextResponse.json({ deleted: deleted }, { status: deleted ? 200 : 404 });
    }
    
    if (parsed.resource === 'projects' && parsed.id) {
      const deleted = mockDb.projects.delete(parsed.id);
      return NextResponse.json({ deleted: deleted }, { status: deleted ? 200 : 404 });
    }
    
    return NextResponse.json({ error: 'Endpoint not found' }, { status: 404 });
  } catch (error) {
    console.error('TaskMeister API error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

