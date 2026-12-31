import WidgetKit
import SwiftUI

// MARK: - Widget Entry Model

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
    typealias Entry = ProphecyEntry
    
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
        )
    }
    
    func getSnapshot(in context: Context, completion: @escaping (ProphecyEntry) -> Void) {
        // For previews - return placeholder data quickly
        completion(placeholder(in: context))
    }
    
    func getTimeline(in context: Context, completion: @escaping (Timeline<ProphecyEntry>) -> Void) {
        // Fetch prophecies from shared storage (App Group)
        let prophecies = loadPropheciesFromSharedStorage()
        
        let entry = ProphecyEntry(
            date: Date(),
            prophecies: prophecies,
            error: nil
        )
        
        // Refresh every 15 minutes
        let nextUpdate = Calendar.current.date(byAdding: .minute, value: 15, to: Date())!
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
    
    // MARK: - Cached Data Model
    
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

// MARK: - Widget Views

struct ProphecyWidgetEntryView: View {
    var entry: ProphecyTimelineProvider.Entry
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

// MARK: - Large Widget View (List)

struct LargeProphecyWidgetView: View {
    let entry: ProphecyEntry
    
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Header
            HStack {
                Text("Prophecies")
                    .font(.system(size: 20, weight: .bold))
                    .foregroundColor(.primary)
                Spacer()
                Image(systemName: "sparkles")
                    .foregroundColor(.blue)
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .padding(.bottom, 8)
            
            Divider()
            
            // Prophecies List
            if entry.prophecies.isEmpty {
                VStack(spacing: 8) {
                    Spacer()
                    Image(systemName: "tray")
                        .font(.system(size: 32))
                        .foregroundColor(.secondary)
                    Text("No prophecies yet")
                        .font(.system(size: 14))
                        .foregroundColor(.secondary)
                    Spacer()
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView {
                    VStack(spacing: 0) {
                        ForEach(entry.prophecies) { prophecy in
                            ProphecyRowView(prophecy: prophecy)
                            if prophecy.id != entry.prophecies.last?.id {
                                Divider()
                                    .padding(.leading, 16)
                            }
                        }
                    }
                }
            }
        }
        .background(Color(.systemBackground))
    }
}

// MARK: - Medium Widget View (2-3 items)

struct MediumProphecyWidgetView: View {
    let entry: ProphecyEntry
    
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Header
            HStack {
                Text("Recent Prophecies")
                    .font(.system(size: 16, weight: .semibold))
                Spacer()
                Image(systemName: "sparkles")
                    .font(.system(size: 14))
                    .foregroundColor(.blue)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            
            Divider()
            
            // Items (2-3)
            VStack(spacing: 0) {
                ForEach(Array(entry.prophecies.prefix(3))) { prophecy in
                    ProphecyRowView(prophecy: prophecy, compact: true)
                    if prophecy.id != entry.prophecies.prefix(3).last?.id {
                        Divider()
                            .padding(.leading, 12)
                    }
                }
            }
        }
        .background(Color(.systemBackground))
    }
}

// MARK: - Small Widget View (Single item)

struct SmallProphecyWidgetView: View {
    let entry: ProphecyEntry
    
    var body: some View {
        if let prophecy = entry.prophecies.first {
            Link(destination: URL(string: "psapp://prophecy/\(prophecy.id)")!) {
                VStack(alignment: .leading, spacing: 6) {
                    // Icon
                    Text(prophecy.icon)
                        .font(.system(size: 32))
                    
                    // Name
                    Text(prophecy.name)
                        .font(.system(size: 14, weight: .semibold))
                        .lineLimit(1)
                    
                    // Preview or Status
                    if let preview = prophecy.preview {
                        Text(preview)
                            .font(.system(size: 12))
                            .foregroundColor(.secondary)
                            .lineLimit(2)
                    } else if let headline = prophecy.headline {
                        Text(headline)
                            .font(.system(size: 12))
                            .foregroundColor(.secondary)
                            .lineLimit(2)
                    } else {
                        Text(prophecy.status.capitalized)
                            .font(.system(size: 11))
                            .foregroundColor(.secondary)
                    }
                    
                    Spacer()
                    
                    // Last run time
                    if let lastRun = prophecy.lastRun {
                        Text(timeAgo(from: lastRun))
                            .font(.system(size: 10))
                            .foregroundColor(.secondary)
                    }
                }
                .padding(12)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .background(Color(.systemBackground))
            }
        } else {
            VStack(spacing: 4) {
                Image(systemName: "tray")
                    .font(.system(size: 24))
                    .foregroundColor(.secondary)
                Text("No prophecies")
                    .font(.system(size: 12))
                    .foregroundColor(.secondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(.systemBackground))
        }
    }
    
    private func timeAgo(from date: Date) -> String {
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .abbreviated
        return formatter.localizedString(for: date, relativeTo: Date())
    }
}

// MARK: - Prophecy Row View

struct ProphecyRowView: View {
    let prophecy: ProphecyEntry.ProphecyWidgetItem
    var compact: Bool = false
    
    var body: some View {
        Link(destination: URL(string: "psapp://prophecy/\(prophecy.id)")!) {
            HStack(spacing: 12) {
                // Icon
                Text(prophecy.icon)
                    .font(.system(size: compact ? 24 : 28))
                    .frame(width: compact ? 32 : 40, height: compact ? 32 : 40)
                
                // Content
                VStack(alignment: .leading, spacing: 4) {
                    Text(prophecy.name)
                        .font(.system(size: compact ? 14 : 16, weight: .semibold))
                        .lineLimit(1)
                        .foregroundColor(.primary)
                    
                    if let preview = prophecy.preview {
                        Text(preview)
                            .font(.system(size: compact ? 12 : 13))
                            .foregroundColor(.secondary)
                            .lineLimit(1)
                    } else if let headline = prophecy.headline {
                        Text(headline)
                            .font(.system(size: compact ? 12 : 13))
                            .foregroundColor(.secondary)
                            .lineLimit(1)
                    }
                }
                
                Spacer()
                
                // Status indicator
                if prophecy.status == "active" {
                    Circle()
                        .fill(Color.green)
                        .frame(width: 8, height: 8)
                }
            }
            .padding(.horizontal, compact ? 12 : 16)
            .padding(.vertical, compact ? 8 : 10)
        }
    }
}

// MARK: - Widget Configuration

@main
struct ProphecyWidget: Widget {
    let kind: String = "ProphecyWidget"
    
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: ProphecyTimelineProvider()) { entry in
            ProphecyWidgetEntryView(entry: entry)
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
