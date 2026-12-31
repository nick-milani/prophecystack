/**
 * Test script for simplified output mapping
 * 
 * Tests:
 * 1. Field discovery from sample output
 * 2. Auto-assignment logic
 * 3. Display mapping application
 */

import { extractAllFields } from '../src/lib/output-schema/field-discovery';
import { autoAssignMapping, type DisplayMapping } from '../src/lib/output-schema/auto-assign';
import { applyDisplayMapping } from '../src/lib/output-schema/apply-display-mapping';

// Test 1: Simple text output
console.log('=== Test 1: Simple Text Output ===');
const textOutput = {
  message: "Good morning! It's 72°F and sunny.",
  temperature: 72,
  condition: "sunny"
};

const textFields = extractAllFields(textOutput);
console.log('Discovered fields:', textFields);
const textMapping = autoAssignMapping(textFields);
console.log('Auto-mapping:', JSON.stringify(textMapping, null, 2));
const textRendered = applyDisplayMapping(textMapping, textOutput);
console.log('Rendered output:', textRendered);
console.log('');

// Test 2: List of items
console.log('=== Test 2: List of Items ===');
const listOutput = {
  title: "Your Tasks",
  tasks: [
    { name: "Buy groceries", due: "Today", priority: "high" },
    { name: "Call mom", due: "Tomorrow", priority: "low" }
  ],
  count: 2
};

const listFields = extractAllFields(listOutput);
console.log('Discovered fields:', listFields.map(f => ({ path: f.path, type: f.type, arrayPath: f.arrayPath })));
const listMapping = autoAssignMapping(listFields);
console.log('Auto-mapping:', JSON.stringify(listMapping, null, 2));
const listRendered = applyDisplayMapping(listMapping, listOutput);
console.log('Rendered output:', {
  headline: listRendered.headline,
  items: listRendered.items?.map(i => ({ label: i.label, sublabel: i.sublabel }))
});
console.log('');

// Test 3: With _display (backward compatible)
console.log('=== Test 3: With _display (Backward Compatible) ===');
const displayOutput = {
  rawData: { some: "data" },
  _display: {
    headline: "Weather Report",
    items: [
      { label: "Monday", sublabel: "72°F" },
      { label: "Tuesday", sublabel: "68°F" }
    ]
  }
};

const displayFields = extractAllFields(displayOutput);
console.log('Discovered fields:', displayFields.map(f => ({ path: f.path, type: f.type })));
const displayMapping = autoAssignMapping(displayFields);
console.log('Auto-mapping:', JSON.stringify(displayMapping, null, 2));
const displayRendered = applyDisplayMapping(displayMapping, displayOutput);
console.log('Rendered output:', {
  headline: displayRendered.headline,
  items: displayRendered.items?.map(i => ({ label: i.label, sublabel: i.sublabel }))
});
console.log('');

// Test 4: Stats output
console.log('=== Test 4: Stats Output ===');
const statsOutput = {
  title: "Dashboard",
  metrics: [
    { value: 72, label: "Temperature", emoji: "🌡️", trend: "up" },
    { value: 95, label: "Humidity", emoji: "💧", trend: "neutral" }
  ]
};

const statsFields = extractAllFields(statsOutput);
console.log('Discovered fields:', statsFields.map(f => ({ path: f.path, type: f.type, arrayPath: f.arrayPath })));
const statsMapping = autoAssignMapping(statsFields);
console.log('Auto-mapping:', JSON.stringify(statsMapping, null, 2));
const statsRendered = applyDisplayMapping(statsMapping, statsOutput);
console.log('Rendered output:', {
  headline: statsRendered.headline,
  stats: statsRendered.stats
});
console.log('');

// Test 5: Images
console.log('=== Test 5: Images ===');
const imagesOutput = {
  title: "Photo Gallery",
  images: [
    "https://example.com/image1.jpg",
    "https://example.com/image2.jpg"
  ]
};

const imagesFields = extractAllFields(imagesOutput);
console.log('Discovered fields:', imagesFields.map(f => ({ path: f.path, type: f.type })));
const imagesMapping = autoAssignMapping(imagesFields);
console.log('Auto-mapping:', JSON.stringify(imagesMapping, null, 2));
const imagesRendered = applyDisplayMapping(imagesMapping, imagesOutput);
console.log('Rendered output:', {
  headline: imagesRendered.headline,
  images: imagesRendered.images
});
console.log('');

console.log('✅ All tests completed!');
