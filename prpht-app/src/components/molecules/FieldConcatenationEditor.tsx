'use client';

import { useState, useRef, useEffect } from 'react';
import type { KeyboardEvent } from 'react';
import type { SegmentMapping, FieldMapping, AvailableField } from '@/lib/types/output-mapping';
import { EmojiPicker } from '@/components/molecules/EmojiPicker';

interface FieldConcatenationEditorProps {
  value: FieldMapping | null;
  availableFields: AvailableField[];
  onChange: (mapping: FieldMapping | null) => void;
  placeholder?: string;
  slotFieldType?: 'string' | 'number' | 'array' | 'object' | 'boolean';
}

/**
 * Simple text input editor for concatenating fields with text
 * Features:
 * - Type text freely (e.g., "Field1 - Field2")
 * - '@' mention trigger for field insertion
 * - Shows fields as @FieldName in the input
 * - "+" button opens field picker at cursor position
 */
export const FieldConcatenationEditor = ({
  value,
  availableFields,
  onChange,
  placeholder = 'Type text or @ to add fields... (e.g., "@firstName - @lastName")',
  slotFieldType = 'string',
}: FieldConcatenationEditorProps) => {
  const parseMappingToInput = (mapping: FieldMapping | null, fields: AvailableField[]): string => {
    if (!mapping) return '';
    
    // Convert to display format
    if (mapping.segments) {
      return mapping.segments.map(seg => {
        if (seg.type === 'field' && seg.field) {
          // Try to find field by exact fieldPath match first
          let field = fields.find(f => f.fieldPath === seg.field?.fieldPath);
          
          // If not found, try matching by stepId and fieldPath
          if (!field && seg.field.stepId && seg.field.fieldPath) {
            field = fields.find(f => 
              f.stepId === seg.field?.stepId && 
              (f.fieldPath === seg.field?.fieldPath || 
               f.fieldPath.endsWith(seg.field?.fieldPath || '') ||
               seg.field?.fieldPath?.endsWith(f.fieldPath))
            );
          }
          
          // If still not found, try partial match (for nested paths)
          if (!field && seg.field.fieldPath) {
            field = fields.find(f => 
              seg.field?.fieldPath?.endsWith(f.fieldPath) || 
              f.fieldPath.endsWith(seg.field?.fieldPath || '') ||
              seg.field?.fieldPath?.includes(f.fieldPath) ||
              f.fieldPath.includes(seg.field?.fieldPath || '')
            );
          }
          
          // Use label if found, otherwise try to extract readable name from fieldPath
          let displayName = '';
          if (field) {
            displayName = field.label;
          } else if (seg.field.fieldPath) {
            // Extract the last meaningful part of the path
            const pathParts = seg.field.fieldPath.split('.');
            // Try to get a readable name from the path
            const lastPart = pathParts[pathParts.length - 1];
            // If it looks like a field name (not a nested path), use it
            if (lastPart && !lastPart.includes('[') && lastPart.length > 0) {
              displayName = lastPart
                .replace(/([A-Z])/g, ' $1')
                .replace(/_/g, ' ')
                .trim()
                .split(' ')
                .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
                .join(' ');
            } else {
              // Fall back to the full path
              displayName = seg.field.fieldPath;
            }
          }
          
          return displayName ? `@${displayName}` : '';
        }
        return seg.text || '';
      }).join('');
    }
    
    // Legacy single field format
    if (mapping.fieldPath && mapping.source) {
      // Try to find field by exact fieldPath match first
      let field = fields.find(f => f.fieldPath === mapping.fieldPath);
      
      // If not found, try partial match
      if (!field) {
        field = fields.find(f => 
          mapping.fieldPath?.endsWith(f.fieldPath) || 
          f.fieldPath.endsWith(mapping.fieldPath || '')
        );
      }
      
      // For fieldPath, try to make it more readable by taking the last part
      const displayName = field?.label || 
        (mapping.fieldPath ? mapping.fieldPath.split('.').pop() || mapping.fieldPath : '') || 
        '';
      return displayName ? `@${displayName}` : '';
    }
    
    return '';
  };

  const [inputValue, setInputValue] = useState(() => parseMappingToInput(value, availableFields));

  const [showFieldPicker, setShowFieldPicker] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionStart, setMentionStart] = useState<number | null>(null);
  const [insertPosition, setInsertPosition] = useState<number | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const emojiButtonRef = useRef<HTMLButtonElement>(null);
  const isInternalChange = useRef(false);

  // Filter compatible fields
  const compatibleFields = availableFields.filter((field) => {
    if (slotFieldType === 'string' && field.fieldType !== 'string' && field.fieldType !== 'number') {
      return false;
    }
    if (slotFieldType === 'number' && field.fieldType !== 'number') return false;
    if (slotFieldType === 'array' && field.fieldType !== 'array') return false;
    if (slotFieldType === 'object' && field.fieldType !== 'object') return false;
    if (slotFieldType === 'boolean' && field.fieldType !== 'boolean') return false;
    return true;
  });

  // Filter fields by mention query
  const filteredFields = mentionQuery
    ? compatibleFields.filter(
        (field) =>
          field.label.toLowerCase().includes(mentionQuery.toLowerCase()) ||
          field.fieldPath.toLowerCase().includes(mentionQuery.toLowerCase()) ||
          field.stepName?.toLowerCase().includes(mentionQuery.toLowerCase())
      )
    : compatibleFields;

  // Parse input value and convert to FieldMapping
  const parseInputToMapping = (text: string): FieldMapping | null => {
    if (!text.trim()) return null;

    // Parse @FieldName patterns
    const segments: SegmentMapping[] = [];
    const regex = /@(\w+)/g;
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(text)) !== null) {
      // Add text before field
      if (match.index > lastIndex) {
        const textBefore = text.slice(lastIndex, match.index);
        if (textBefore.trim()) {
          segments.push({ type: 'text', text: textBefore });
        }
      }

      // Find field by label or fieldPath
      const fieldName = match[1];
      const field = compatibleFields.find(
        (f) => f.label.toLowerCase() === fieldName.toLowerCase() || 
               f.fieldPath.toLowerCase().includes(fieldName.toLowerCase())
      );

      if (field) {
        segments.push({
          type: 'field',
          field: {
            source: field.source,
            stepId: field.stepId,
            stepName: field.stepName,
            fieldPath: field.fieldPath,
            fallback: field.sampleValue ? String(field.sampleValue) : undefined,
            transform: field.fieldType === 'number' ? 'format_currency' : undefined,
          },
        });
      } else {
        // Field not found, keep as text
        segments.push({ type: 'text', text: match[0] });
      }

      lastIndex = regex.lastIndex;
    }

    // Add remaining text
    if (lastIndex < text.length) {
      const textAfter = text.slice(lastIndex);
      if (textAfter.trim()) {
        segments.push({ type: 'text', text: textAfter });
      }
    }

    // If no segments, return null
    if (segments.length === 0) return null;

    // Convert to FieldMapping format
    if (segments.length === 1 && segments[0].type === 'field' && segments[0].field) {
      // Single field - use legacy format
      return {
        source: segments[0].field.source,
        stepId: segments[0].field.stepId,
        stepName: segments[0].field.stepName,
        fieldPath: segments[0].field.fieldPath,
        fallback: segments[0].field.fallback,
        transform: segments[0].field.transform,
      };
    }

    // Multiple segments - use new format
    return { segments };
  };

  // Sync input value when value prop or availableFields change (e.g., when mapping loads from API)
  useEffect(() => {
    if (value) {
      const parsed = parseMappingToInput(value, availableFields);
      console.log('[FieldConcatenationEditor] Parsing mapping:', {
        hasValue: !!value,
        hasFields: availableFields.length > 0,
        parsed,
        currentInput: inputValue,
        mapping: value,
      });
      // Always update if we have a value and the parsed result is different
      // This ensures we update when fields load even if we had a partial parse before
      if (parsed !== inputValue) {
        console.log('[FieldConcatenationEditor] Updating input value from', inputValue, 'to', parsed);
        isInternalChange.current = true;
        setInputValue(parsed);
      }
    } else if (!value && inputValue) {
      // Only clear if value prop is explicitly null and we have input
      isInternalChange.current = true;
      setInputValue('');
    }
  }, [value, availableFields]); // Depend on availableFields array to re-parse when fields load

  // Update parent when input changes (but skip if this is from prop sync)
  useEffect(() => {
    if (isInternalChange.current) {
      isInternalChange.current = false;
      return;
    }
    const mapping = parseInputToMapping(inputValue);
    onChange(mapping);
  }, [inputValue]);

  // Handle input change
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    isInternalChange.current = true;
    setInputValue(newValue);

    // Check for '@' mention trigger
    const cursorPos = e.target.selectionStart || 0;
    const textBeforeCursor = newValue.slice(0, cursorPos);
    const atIndex = textBeforeCursor.lastIndexOf('@');
    
    if (atIndex !== -1) {
      // Check if there's a space or other character that would close the mention
      const textAfterAt = textBeforeCursor.slice(atIndex + 1);
      const mentionClosed = textAfterAt.includes(' ') || textAfterAt.includes('-') || textAfterAt.includes('\n');
      
      if (!mentionClosed) {
        // User typed '@' and is still typing the query - show field picker
        const query = textAfterAt;
        setMentionQuery(query);
        setMentionStart(atIndex);
        setShowFieldPicker(true);
      } else {
        // '@' was closed - hide picker
        setShowFieldPicker(false);
        setMentionStart(null);
        setMentionQuery('');
      }
    } else {
      // No '@' found - hide picker
      setShowFieldPicker(false);
      setMentionStart(null);
      setMentionQuery('');
    }
  };

  // Insert field at mention position or specified position
  const insertField = (field: AvailableField, position?: number) => {
    const pos = position !== undefined ? position : (inputRef.current?.selectionStart || inputValue.length);
    const before = inputValue.slice(0, pos);
    const after = inputValue.slice(pos);

    // Remove '@' and query if inserting at mention
    let insertText = `@${field.label}`;
    if (mentionStart !== null && pos === mentionStart + 1 + mentionQuery.length) {
      // Replace '@query' with '@FieldName'
      const beforeMention = inputValue.slice(0, mentionStart);
      const afterMention = inputValue.slice(mentionStart + 1 + mentionQuery.length);
      setInputValue(beforeMention + insertText + afterMention);
    } else {
      // Insert at cursor position
      setInputValue(before + insertText + after);
    }

    setShowFieldPicker(false);
    setMentionStart(null);
    setMentionQuery('');
    
    // Focus input and set cursor position
    setTimeout(() => {
      inputRef.current?.focus();
      const newPos = pos + insertText.length;
      inputRef.current?.setSelectionRange(newPos, newPos);
    }, 0);
  };

  // Handle "+" button click - open field picker at cursor
  const handleAddField = (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent click outside handler from firing
    const cursorPos = inputRef.current?.selectionStart || inputValue.length;
    setInsertPosition(cursorPos);
    setMentionQuery('');
    setShowFieldPicker(true);
    setShowEmojiPicker(false); // Close emoji picker if open
    // Focus input to show cursor position
    setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  };

  // Handle emoji button click - open emoji picker at cursor
  const handleAddEmoji = (e: React.MouseEvent) => {
    e.stopPropagation();
    const cursorPos = inputRef.current?.selectionStart || inputValue.length;
    setInsertPosition(cursorPos);
    setShowEmojiPicker(true);
    setShowFieldPicker(false); // Close field picker if open
    setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  };

  // Insert emoji at cursor position
  const handleEmojiSelect = (emoji: string) => {
    const pos = insertPosition !== null ? insertPosition : (inputRef.current?.selectionStart || inputValue.length);
    const before = inputValue.slice(0, pos);
    const after = inputValue.slice(pos);
    isInternalChange.current = true;
    setInputValue(before + emoji + after);
    setShowEmojiPicker(false);
    setInsertPosition(null);
    
    // Focus input and set cursor position after emoji
    setTimeout(() => {
      inputRef.current?.focus();
      const newPos = pos + emoji.length;
      inputRef.current?.setSelectionRange(newPos, newPos);
    }, 0);
  };

  // Handle field selection from picker
  const handleFieldSelect = (field: AvailableField) => {
    if (insertPosition !== null) {
      insertField(field, insertPosition);
      setInsertPosition(null);
    } else if (mentionStart !== null) {
      insertField(field);
    } else {
      // Insert at end
      insertField(field, inputValue.length);
    }
  };

  // Close picker on escape
  useEffect(() => {
    const handleEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && (showFieldPicker || showEmojiPicker)) {
        setShowFieldPicker(false);
        setShowEmojiPicker(false);
        setMentionStart(null);
        setInsertPosition(null);
        setMentionQuery('');
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [showFieldPicker, showEmojiPicker]);

  // Close on click outside
  useEffect(() => {
    if (!showFieldPicker && !showEmojiPicker) return;
    
    const handleClickOutside = (e: globalThis.MouseEvent) => {
      const target = e.target as HTMLElement;
      const isClickingPicker = pickerRef.current?.contains(target) || emojiPickerRef.current?.contains(target);
      const isClickingInput = inputRef.current?.contains(target);
      const isClickingAddButton = target?.closest('button[title="Add field"]');
      const isClickingEmojiButton = emojiButtonRef.current?.contains(target);
      
      if (!isClickingPicker && !isClickingInput && !isClickingAddButton && !isClickingEmojiButton) {
        setShowFieldPicker(false);
        setShowEmojiPicker(false);
        setMentionStart(null);
        setInsertPosition(null);
        setMentionQuery('');
      }
    };
    // Use a small delay to avoid immediate close
    const timer = setTimeout(() => {
      document.addEventListener('click', handleClickOutside, true);
    }, 100);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', handleClickOutside, true);
    };
  }, [showFieldPicker, showEmojiPicker]);

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={handleInputChange}
          placeholder={placeholder}
          style={{
            flex: 1,
            padding: '0.75rem',
            background: 'rgba(0,0,0,0.3)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '8px',
            color: '#f2f2ff',
            fontSize: '0.9rem',
            fontFamily: 'inherit',
            outline: 'none',
            transition: 'all 0.2s ease',
          }}
          onFocus={(e) => {
            e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
            e.currentTarget.style.boxShadow = '0 0 0 2px rgba(0,255,65,0.1)';
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
            e.currentTarget.style.boxShadow = 'none';
          }}
        />
        <button
          onClick={handleAddField}
          type="button"
          title="Add field"
          style={{
            padding: '0.75rem',
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '8px',
            color: '#9a9ab5',
            cursor: 'pointer',
            fontSize: '1.2rem',
            lineHeight: 1,
            transition: 'all 0.2s ease',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: '40px',
            height: '40px',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
            e.currentTarget.style.borderColor = 'rgba(0,255,65,0.3)';
            e.currentTarget.style.color = '#00ff41';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
            e.currentTarget.style.color = '#9a9ab5';
          }}
        >
          +
        </button>
        <div style={{ position: 'relative' }}>
          <button
            ref={emojiButtonRef}
            onClick={handleAddEmoji}
            type="button"
            title="Add emoji"
            style={{
              padding: '0.75rem',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '8px',
              color: '#9a9ab5',
              cursor: 'pointer',
              fontSize: '1.2rem',
              lineHeight: 1,
              transition: 'all 0.2s ease',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: '40px',
              height: '40px',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255,186,10,0.1)';
              e.currentTarget.style.borderColor = 'rgba(255,186,10,0.3)';
              e.currentTarget.style.color = '#ffba0a';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
              e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
              e.currentTarget.style.color = '#9a9ab5';
            }}
          >
            😀
          </button>

          {/* Emoji Picker - positioned relative to button */}
          {showEmojiPicker && (
            <div
              ref={emojiPickerRef}
              style={{
                position: 'absolute',
                bottom: '100%',
                right: 0,
                marginBottom: '0.5rem',
                zIndex: 1001,
                width: '400px',
                maxWidth: 'calc(100vw - 2rem)',
              }}
            >
              <EmojiPicker
                onSelect={handleEmojiSelect}
                onClose={() => {
                  setShowEmojiPicker(false);
                  setInsertPosition(null);
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Field Picker Dropdown */}
      {showFieldPicker && (
        <div
          ref={pickerRef}
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            marginTop: '0.5rem',
            background: 'rgba(10,10,16,0.98)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '8px',
            maxHeight: '300px',
            overflowY: 'auto',
            zIndex: 1000,
            boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
          }}
        >
          {filteredFields.length === 0 ? (
            <div style={{ padding: '1rem', textAlign: 'center', color: '#9a9ab5' }}>
              {mentionQuery ? 'No fields match your search' : 'No compatible fields available'}
            </div>
          ) : (
            <div style={{ padding: '0.5rem' }}>
              {filteredFields.map((field) => (
                <button
                  key={field.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleFieldSelect(field);
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.75rem',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'all 0.2s ease',
                    color: '#f2f2ff',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <div
                    style={{
                      width: '32px',
                      height: '32px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'rgba(0,255,65,0.1)',
                      borderRadius: '6px',
                      color: '#00ff41',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      flexShrink: 0,
                    }}
                  >
                    {field.fieldType === 'string' && 'T'}
                    {field.fieldType === 'number' && '#'}
                    {field.fieldType === 'array' && '[]'}
                    {field.fieldType === 'object' && '{}'}
                    {field.fieldType === 'boolean' && '✓'}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        marginBottom: '0.25rem',
                      }}
                    >
                      {field.label}
                    </div>
                    <div
                      style={{
                        fontSize: '0.75rem',
                        color: '#9a9ab5',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {field.fieldPath}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
