//
//  ProphecyWidget.swift
//  ProphecyWidget
//
//  Created by Nick Milani on 1/19/26.
//

import WidgetKit
import SwiftUI

// MARK: - Timeline Entry

struct ProphecyEntry: TimelineEntry {
    let date: Date
    let prophecies: [ProphecyWidgetItem]
    let error: String?
    
    struct ProphecyWidgetItem: Identifiable {
        let id: String
        let name: String
        let icon: String
        let status: String
        let lastRun: Date?
        let preview: String?
        let headline: String?
    }
}

// MARK: - Timeline Provider

struct ProphecyTimelineProvider: TimelineProvider {
    func placeholder(in context: Context) -> ProphecyEntry {
        ProphecyEntry(
            date: Date(),
            prophecies: [
                ProphecyEntry.ProphecyWidgetItem(
                    id: "1",
                    name: "Daily News Digest",
                    icon: "📰",
                    status: "active",
                    lastRun: Date(),
                    preview: "5 new stories",
                    headline: "Top Tech News"
                ),
            ],
            error: nil
        )
    }
    
    func getSnapshot(in context: Context, completion: @escaping (ProphecyEntry) -> Void) {
        let entry = ProphecyEntry(
            date: Date(),
            prophecies: loadPropheciesFromSharedStorage(),
            error: nil
        )
        completion(entry)
    }
    
    func getTimeline(in context: Context, completion: @escaping (Timeline<ProphecyEntry>) -> Void) {
        let currentDate = Date()
        let prophecies = loadPropheciesFromSharedStorage()
        
        let entry = ProphecyEntry(
            date: currentDate,
            prophecies: prophecies,
            error: nil
        )
        
        // Refresh every 15 minutes
        let nextUpdate = Calendar.current.date(byAdding: .minute, value: 15, to: currentDate)!
        let timeline = Timeline(entries: [entry], policy: .after(nextUpdate))
        completion(timeline)
    }
    
    // MARK: - Data Loading
    
    private func loadPropheciesFromSharedStorage() -> [ProphecyEntry.ProphecyWidgetItem] {
        guard let sharedDefaults = UserDefaults(suiteName: "group.com.prophecystack.psapp") else {
            return []
        }
        
        guard let data = sharedDefaults.data(forKey: "prophecies_cache"),
              let prophecies = try? JSONDecoder().decode([CachedProphecy].self, from: data) else {
            return []
        }
        
        // Convert to widget items, sorted by last run (most recent first)
        return prophecies
            .sorted { ($0.lastRun ?? Date.distantPast) > ($1.lastRun ?? Date.distantPast) }
            .prefix(5) // Show top 5 most recent
            .map { prophecy in
                ProphecyEntry.ProphecyWidgetItem(
                    id: prophecy.id,
                    name: prophecy.name,
                    icon: prophecy.icon ?? "✨",
                    status: prophecy.status,
                    lastRun: prophecy.lastRun,
                    preview: prophecy.latestRun?.preview,
                    headline: prophecy.latestRun?.headline
                )
            }
    }
    
    // MARK: - Private Models
    
    private struct CachedProphecy: Codable {
        let id: String
        let name: String
        let icon: String?
        let status: String
        let lastRun: Date?
        let latestRun: LatestRun?
        
        struct LatestRun: Codable {
            let headline: String?
            let preview: String?
        }
    }
}

// MARK: - Widget Entry View

struct ProphecyWidgetEntryView: View {
    var entry: ProphecyEntry
    
    @Environment(\.widgetFamily) var family
    
    var body: some View {
        switch family {
        case .systemLarge:
            LargeProphecyWidgetView(entry: entry)
        case .systemMedium:
            MediumProphecyWidgetView(entry: entry)
        case .systemSmall:
            SmallProphecyWidgetView(entry: entry)
        default:
            LargeProphecyWidgetView(entry: entry)
        }
    }
}

// MARK: - Widget Views

struct LargeProphecyWidgetView: View {
    let entry: ProphecyEntry
    
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let error = entry.error {
                Text("Error: \(error)")
                    .font(.caption)
                    .foregroundColor(.red)
            } else if entry.prophecies.isEmpty {
                VStack(spacing: 8) {
                    Image(systemName: "sparkles")
                        .font(.title)
                        .foregroundColor(.secondary)
                    Text("No prophecies yet")
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ForEach(entry.prophecies) { prophecy in
                    ProphecyRow(prophecy: prophecy)
                }
            }
        }
        .padding()
    }
}

struct MediumProphecyWidgetView: View {
    let entry: ProphecyEntry
    
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let error = entry.error {
                Text("Error: \(error)")
                    .font(.caption)
                    .foregroundColor(.red)
            } else if entry.prophecies.isEmpty {
                VStack(spacing: 8) {
                    Image(systemName: "sparkles")
                        .font(.title2)
                        .foregroundColor(.secondary)
                    Text("No prophecies yet")
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ForEach(Array(entry.prophecies.prefix(3))) { prophecy in
                    ProphecyRow(prophecy: prophecy)
                }
            }
        }
        .padding()
    }
}

struct SmallProphecyWidgetView: View {
    let entry: ProphecyEntry
    
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let error = entry.error {
                Text("Error")
                    .font(.caption)
                    .foregroundColor(.red)
            } else if entry.prophecies.isEmpty {
                VStack(spacing: 4) {
                    Image(systemName: "sparkles")
                        .font(.title3)
                        .foregroundColor(.secondary)
                    Text("No prophecies")
                        .font(.caption2)
                        .foregroundColor(.secondary)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let first = entry.prophecies.first {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 6) {
                        Text(first.icon)
                            .font(.title3)
                        Text(first.name)
                            .font(.caption)
                            .fontWeight(.medium)
                            .lineLimit(1)
                    }
                    
                    if let headline = first.headline {
                        Text(headline)
                            .font(.caption2)
                            .foregroundColor(.secondary)
                            .lineLimit(2)
                    } else if let preview = first.preview {
                        Text(preview)
                            .font(.caption2)
                            .foregroundColor(.secondary)
                            .lineLimit(2)
                    }
                }
            }
        }
        .padding()
    }
}

struct ProphecyRow: View {
    let prophecy: ProphecyEntry.ProphecyWidgetItem
    
    var body: some View {
        Link(destination: URL(string: "psapp://prophecy/\(prophecy.id)")!) {
            HStack(spacing: 10) {
                Text(prophecy.icon)
                    .font(.title3)
                
                VStack(alignment: .leading, spacing: 2) {
                    Text(prophecy.name)
                        .font(.caption)
                        .fontWeight(.medium)
                        .lineLimit(1)
                    
                    if let headline = prophecy.headline {
                        Text(headline)
                            .font(.caption2)
                            .foregroundColor(.secondary)
                            .lineLimit(1)
                    } else if let preview = prophecy.preview {
                        Text(preview)
                            .font(.caption2)
                            .foregroundColor(.secondary)
                            .lineLimit(1)
                    }
                }
                
                Spacer()
            }
        }
        .buttonStyle(.plain)
    }
}

// MARK: - Widget

@main
struct ProphecyWidget: Widget {
    let kind: String = "ProphecyWidget"
    
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: ProphecyTimelineProvider()) { entry in
            ProphecyWidgetEntryView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("Prophecies")
        .description("View your recent prophecy runs on your home screen.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

// MARK: - Preview

struct ProphecyWidget_Previews: PreviewProvider {
    static var previews: some View {
        ProphecyWidgetEntryView(entry: ProphecyEntry(
            date: Date(),
            prophecies: [
                ProphecyEntry.ProphecyWidgetItem(
                    id: "1",
                    name: "Daily News Digest",
                    icon: "📰",
                    status: "active",
                    lastRun: Date(),
                    preview: "5 new stories",
                    headline: "Top Tech News"
                ),
                ProphecyEntry.ProphecyWidgetItem(
                    id: "2",
                    name: "Weather Forecast",
                    icon: "🌤️",
                    status: "active",
                    lastRun: Date().addingTimeInterval(-3600),
                    preview: "72°F, Sunny",
                    headline: nil
                ),
            ],
            error: nil
        ))
        .previewContext(WidgetPreviewContext(family: .systemLarge))
    }
}
