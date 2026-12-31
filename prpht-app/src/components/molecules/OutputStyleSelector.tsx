'use client';

import { OutputStyle } from '@/lib/types/output-mapping';

interface OutputStyleSelectorProps {
  selectedStyle: OutputStyle;
  onStyleChange: (style: OutputStyle) => void;
}

const OUTPUT_STYLES: Array<{ value: OutputStyle; label: string; description: string }> = [
  { value: 'text', label: 'Text', description: 'Clean formatted text' },
  { value: 'carousel', label: 'Carousel', description: 'Swipeable cards (5+ items)' },
  { value: 'list', label: 'List', description: 'Bulleted items with icons' },
  { value: 'cards', label: 'Cards', description: 'Stacked cards (2-5 items)' },
  { value: 'grid', label: 'Grid', description: 'Horizontal grid (2-3 per row)' },
  { value: 'stats', label: 'Stats', description: 'Big numbers with labels' },
  { value: 'summary', label: 'Summary', description: 'Headline + key points' },
];

export const OutputStyleSelector = ({ selectedStyle, onStyleChange }: OutputStyleSelectorProps) => {
  const selectedStyleInfo = OUTPUT_STYLES.find(s => s.value === selectedStyle);

  return (
    <select
      value={selectedStyle}
      onChange={(e) => onStyleChange(e.target.value as OutputStyle)}
      style={{
        width: '100%',
        padding: '0.75rem 1rem',
        background: 'rgba(0,0,0,0.3)',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: '8px',
        color: '#f2f2ff',
        fontSize: '0.9rem',
        cursor: 'pointer',
        transition: 'all 0.2s ease',
        outline: 'none',
        fontFamily: 'inherit',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = 'rgba(0,255,65,0.3)';
        e.currentTarget.style.background = 'rgba(0,0,0,0.4)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
        e.currentTarget.style.background = 'rgba(0,0,0,0.3)';
      }}
      onFocus={(e) => {
        e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
        e.currentTarget.style.boxShadow = '0 0 0 2px rgba(0,255,65,0.1)';
      }}
      onBlur={(e) => {
        e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
        e.currentTarget.style.boxShadow = 'none';
      }}
    >
      {OUTPUT_STYLES.map((style) => (
        <option key={style.value} value={style.value}>
          {style.label} - {style.description}
        </option>
      ))}
    </select>
  );
};
