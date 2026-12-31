import SwiftUI
import WidgetKit

struct TonightEntry: TimelineEntry {
    var date: Date
    var isSignedIn = true
    /// Today first, then the days after it.
    var days: [PlanDay]

    var tonight: Meal? { days.first { $0.date == DateKey.make(date) }?.meal }
    var upcoming: [PlanDay] { days.filter { $0.date > DateKey.make(date) } }
}

struct TonightProvider: TimelineProvider {
    private static let sample: TonightEntry = {
        func meal(_ title: String, _ minutes: Int) -> Meal {
            Meal(
                recipe: Recipe(
                    id: title, title: title, description: "", ingredients: [], steps: [],
                    prepTimeMinutes: minutes, cookTimeMinutes: 0, servings: 4, isFavorite: false
                ),
                locked: false
            )
        }
        let meals = [meal("Tacos", 25), meal("Stir Fry", 25), meal("Pizza Night", 20), meal("Burgers", 25)]
        return TonightEntry(
            date: .now,
            days: meals.enumerated().map { offset, meal in
                PlanDay(date: DateKey.make(Calendar.current.date(byAdding: .day, value: offset, to: .now)!), meal: meal)
            }
        )
    }()

    func placeholder(in context: Context) -> TonightEntry { Self.sample }

    func getSnapshot(in context: Context, completion: @escaping @Sendable (TonightEntry) -> Void) {
        if context.isPreview { return completion(Self.sample) }
        completion(TonightEntry(date: .now, isSignedIn: TokenStore.token != nil, days: LocalStore.plan?.days ?? []))
    }

    func getTimeline(in context: Context, completion: @escaping @Sendable (Timeline<TonightEntry>) -> Void) {
        Task {
            let now = Date.now
            guard let api = try? API.signedIn() else {
                return completion(Timeline(entries: [TonightEntry(date: now, isSignedIn: false, days: [])], policy: .never))
            }
            let latest = try? await api.plan()
            let days = (latest ?? LocalStore.plan)?.days ?? []
            // A second entry at midnight moves on to the next dinner even if a refresh is late
            let midnight = Calendar.current.startOfDay(for: Calendar.current.date(byAdding: .day, value: 1, to: now)!)
            let entries = [TonightEntry(date: now, days: days), TonightEntry(date: midnight, days: days)]
            completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(latest == nil ? 15 * 60 : 60 * 60))))
        }
    }
}

struct TonightWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: TonightEntry

    private var title: String {
        entry.isSignedIn ? entry.tonight?.title ?? "Nothing planned" : "Open the app to get started"
    }

    var body: some View {
        content.containerBackground(for: .widget) { Theme.background }
    }

    @ViewBuilder private var content: some View {
        switch family {
        #if os(iOS)
        case .accessoryInline:
            Label(title, systemImage: "fork.knife")
        case .accessoryRectangular:
            VStack(alignment: .leading) {
                Label("Tonight", systemImage: "fork.knife").font(.caption)
                Text(title).font(.headline).lineLimit(2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        #endif
        case .systemMedium:
            HStack(alignment: .top, spacing: 16) {
                tonight
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(entry.upcoming.prefix(3)) { day in
                        VStack(alignment: .leading, spacing: 0) {
                            Text(DateKey.date(day.date)?.formatted(.dateTime.weekday(.wide)) ?? "")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                            Text(day.meal?.title ?? "—").font(.caption).lineLimit(1)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        default:
            tonight
        }
    }

    private var tonight: some View {
        VStack(alignment: .leading, spacing: 4) {
            Label("Tonight", systemImage: "fork.knife").font(.caption).foregroundStyle(Theme.accent)
            Spacer(minLength: 0)
            Text(title).font(Theme.display(.title3)).lineLimit(3).minimumScaleFactor(0.8)
            if let note = entry.tonight?.note { Text(note).font(.caption).foregroundStyle(.secondary) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

@main
struct TonightWidget: Widget {
    private var families: [WidgetFamily] {
        #if os(iOS)
        [.systemSmall, .systemMedium, .accessoryInline, .accessoryRectangular]
        #else
        [.systemSmall, .systemMedium]
        #endif
    }

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Tonight", provider: TonightProvider()) { TonightWidgetView(entry: $0) }
            .configurationDisplayName("Tonight's Dinner")
            .description("What's for dinner tonight and the next few days.")
            .supportedFamilies(families)
    }
}
