import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  agentType?: string; // Which agent responded (e.g., 'architect', 'coder', 'guide')
  quickActions?: {
    label: string;
    action: string;
  }[];
  actionButton?: {
    text: string;
    url: string;
    provider?: string;
  };
  toolResults?: any[];
  toolCalls?: any[]; // The tool calls that were made
}

// Context chips - rich context that gets sent to the agent
export interface ContextChip {
  id: string;
  type: 'prophecy' | 'step' | 'integration' | 'run' | 'error' | 'triggers';
  label: string;
  addedAt: Date; // Track when chip was added for staleness
  data: {
    // Common
    id?: string;
    name?: string;
    
    // Prophecy/Step context
    prophecyId?: string;
    prophecyName?: string;
    stepId?: string;
    stepName?: string;
    stepCode?: string;
    stepNames?: string[]; // For prophecy context - list of existing steps
    
    // Integration context
    integrationId?: string;
    provider?: string;
    
    // Run context
    runId?: string;
    environment?: string;
    status?: string;
    
    // Error context
    errorMessage?: string;
    errorType?: string;
    logs?: string[];
    
    // Multiple step errors (for bundled Test All failures)
    failedSteps?: Array<{
      stepName: string;
      stepCode: string;
      error: string;
      logs: string[];
    }>;
    totalFailed?: number;
    
    // Trigger context
    context?: string; // e.g., 'triggers', 'variables', etc.
    existingTriggers?: Array<{
      type: string;
      name: string | null;
      environment: string | undefined;
      isEnabled: boolean;
    }>;
  };
}

interface AgentState {
  // Mode
  currentMode: 'app' | 'agent';
  lastAppView: string;
  
  // Chat
  chatHistory: AgentMessage[];
  isListening: boolean;
  
  // Context chips (shown in UI)
  contextChips: ContextChip[];
  
  // Track if context has been sent to avoid repeating it on confirmations
  contextSentInMessage: boolean;
  
  // Pending message to auto-submit when agent view opens
  pendingMessage: string | null;
  
  // Legacy context (for backwards compatibility)
  currentContext: {
    view?: string;
    prophecyId?: string;
    integrationId?: string;
  };
  
  // Actions
  setMode: (mode: 'app' | 'agent') => void;
  setLastAppView: (view: string) => void;
  addMessage: (message: Omit<AgentMessage, 'id' | 'timestamp'>) => void;
  clearChat: () => void;
  toggleListening: () => void;
  setContext: (context: AgentState['currentContext']) => void;
  
  // Context chip actions
  addContextChip: (chip: Omit<ContextChip, 'id'>) => void;
  removeContextChip: (chipId: string) => void;
  clearContextChips: () => void;
  setContextChips: (chips: Omit<ContextChip, 'id'>[]) => void;
  markContextSent: () => void;
  
  // Pending message action
  setPendingMessage: (message: string | null) => void;
}

export const useAgentStore = create<AgentState>()(
  persist(
    (set) => ({
      // Initial state
      currentMode: 'app',
      lastAppView: 'dashboard',
      chatHistory: [],
      isListening: false,
      contextChips: [],
      contextSentInMessage: false,
      pendingMessage: null,
      currentContext: {},

      // Actions
      setMode: (mode) => set({ currentMode: mode }),
      
      setLastAppView: (view) => set({ lastAppView: view }),
      
      addMessage: (message) =>
        set((state) => ({
          chatHistory: [
            ...state.chatHistory,
            {
              ...message,
              id: `msg-${Date.now()}-${Math.random()}`,
              timestamp: new Date(),
            },
          ],
        })),
      
      clearChat: () => set({ chatHistory: [], contextChips: [] }),
      
      toggleListening: () =>
        set((state) => ({ isListening: !state.isListening })),
      
      setContext: (context) =>
        set((state) => ({
          currentContext: { ...state.currentContext, ...context },
        })),
      
      // Context chip actions
      addContextChip: (chip) =>
        set((state) => {
          // Don't add duplicate chips (same type + same primary id)
          const exists = state.contextChips.some(
            (c) => c.type === chip.type && 
                   (c.data.id === chip.data.id || 
                    c.data.stepId === chip.data.stepId ||
                    c.data.runId === chip.data.runId)
          );
          if (exists) return state;
          
          return {
            contextChips: [
              ...state.contextChips,
              { 
                ...chip, 
                id: `chip-${Date.now()}-${Math.random()}`,
                addedAt: new Date(),
              },
            ],
            contextSentInMessage: false, // New chip added, need to send context
          };
        }),
      
      removeContextChip: (chipId) =>
        set((state) => ({
          contextChips: state.contextChips.filter((c) => c.id !== chipId),
        })),
      
      clearContextChips: () => set({ contextChips: [], contextSentInMessage: false }),
      
      setContextChips: (chips) =>
        set({
          contextChips: chips.map((chip) => ({
            ...chip,
            id: `chip-${Date.now()}-${Math.random()}`,
            addedAt: new Date(),
          })),
          contextSentInMessage: false, // Reset when new chips are set
        }),
      
      markContextSent: () => set({ contextSentInMessage: true }),
      
      setPendingMessage: (message) => set({ 
        pendingMessage: message,
        // Reset contextSentInMessage so context gets included with the pending message
        // Don't clear contextChips - they may have been set intentionally before this call
        ...(message ? { contextSentInMessage: false } : {}),
      }),
    }),
    {
      name: 'agent-storage',
      partialize: (state) => ({
        // Persist chat history, last view, and context chips for better context retention
        chatHistory: state.chatHistory,
        lastAppView: state.lastAppView,
        contextChips: state.contextChips, // Persist context chips across sessions
      }),
      merge: (persistedState: any, currentState: AgentState) => {
        // Deserialize timestamps from strings back to Date objects
        if (persistedState?.chatHistory) {
          persistedState.chatHistory = persistedState.chatHistory.map((msg: any) => ({
            ...msg,
            timestamp: msg.timestamp instanceof Date ? msg.timestamp : new Date(msg.timestamp),
          }));
        }
        
        // Deserialize context chips timestamps
        if (persistedState?.contextChips) {
          persistedState.contextChips = persistedState.contextChips.map((chip: any) => ({
            ...chip,
            addedAt: chip.addedAt instanceof Date ? chip.addedAt : new Date(chip.addedAt),
          }));
        }
        
        // Merge: prefer persisted chat history and context chips (they have the full conversation)
        // but keep current context chips if they're newer (user might have added context)
        const mergedState = { ...currentState, ...persistedState };
        
        // If current state has newer context chips, merge them intelligently
        if (currentState.contextChips.length > 0 && persistedState?.contextChips) {
          // Combine chips, avoiding duplicates
          const chipMap = new Map();
          // First add persisted chips
          persistedState.contextChips.forEach((chip: ContextChip) => {
            const key = `${chip.type}-${chip.data.id || chip.data.stepId || chip.data.runId || chip.data.integrationId}`;
            chipMap.set(key, chip);
          });
          // Then add current chips (they override if same key, or add if new)
          currentState.contextChips.forEach((chip: ContextChip) => {
            const key = `${chip.type}-${chip.data.id || chip.data.stepId || chip.data.runId || chip.data.integrationId}`;
            chipMap.set(key, chip);
          });
          mergedState.contextChips = Array.from(chipMap.values());
        }
        
        return mergedState;
      },
    }
  )
);

