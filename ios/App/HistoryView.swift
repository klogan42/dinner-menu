import SwiftUI

/// What was for dinner lately, and when each meal was last eaten and each restaurant last visited. Most recent first.
struct HistoryView: View {
    private enum Kind: String, CaseIterable, Identifiable {
        case recent = "Past 2 Weeks", meals = "Meals", restaurants = "Restaurants"
        var id: Self { self }

        var prompt: String {
            switch self {
            case .recent: "Search dinners"
            case .meals: "Search meals"
            case .restaurants: "Search restaurants"
            }
        }
    }

    private struct Row: Identifiable {
        var id: String
        var title: String
        /// Days it was eaten, newest first.
        var dates: [String]
    }

    @Environment(AppModel.self) private var model
    @State private var kind = Kind.recent
    @State private var search = ""
    @State private var isLoading = true
    /// The 14 days before today. Nil until they've loaded.
    @State private var recent: [PlanDay]?
    @State private var picking: PickRequest?

    /// Recent days that had a dinner, newest first.
    private var recentDinners: [PlanDay] {
        (recent ?? []).reversed().filter { day in
            guard let meal = day.meal else { return false }
            return search.isEmpty || meal.title.localizedCaseInsensitiveContains(search)
        }
    }

    /// Nil until everything it needs has loaded.
    private var rows: [Row]? {
        let all: [Row?]
        switch kind {
        case .recent:
            return nil
        case .meals:
            // There are always the built-in entries, so none at all means they haven't loaded
            guard !model.recipes.isEmpty else { return nil }
            all = model.recipes.filter(\.isReal).map { recipe in
                model.history(of: recipe).map { Row(id: recipe.id, title: recipe.title, dates: $0) }
            }
        case .restaurants:
            guard let restaurants = model.restaurants else { return nil }
            all = restaurants.map { place in
                model.history(of: place).map { Row(id: place.id, title: place.name, dates: $0) }
            }
        }
        let loaded = all.compactMap { $0 }
        guard loaded.count == all.count else { return nil }
        return loaded.sorted {
            let (a, b) = ($0.dates.first ?? "", $1.dates.first ?? "")
            return a == b ? $0.title.localizedStandardCompare($1.title) == .orderedAscending : a > b
        }
    }

    private var matches: [Row] {
        let rows = rows ?? []
        return search.isEmpty ? rows : rows.filter { $0.title.localizedCaseInsensitiveContains(search) }
    }

    private var isEmpty: Bool { kind == .recent ? recentDinners.isEmpty : matches.isEmpty }
    private var hasLoaded: Bool { kind == .recent ? recent != nil : rows != nil }

    var body: some View {
        List {
            Section {
                Picker("Show", selection: $kind) {
                    ForEach(Kind.allCases) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
            }
            if kind == .recent {
                let weekAgo = DateKey.adding(-7, to: DateKey.make())
                recentSection("Last 7 Days", recentDinners.filter { $0.date >= weekAgo })
                recentSection("The Week Before", recentDinners.filter { $0.date < weekAgo })
            }
            Section {
                ForEach(matches) { row in
                    if let last = row.dates.first {
                        NavigationLink { HistoryDatesView(title: row.title, dates: row.dates) } label: {
                            LabeledContent {
                                Text(HistoryDate.ago(last))
                            } label: {
                                Text(row.title)
                                Text(HistoryDate.full(last))
                            }
                        }
                    } else {
                        LabeledContent(row.title, value: "Not yet")
                    }
                }
            }
        }
        .overlay {
            if !isEmpty {
                EmptyView()
            } else if !hasLoaded {
                if isLoading {
                    ProgressView()
                } else if model.isOffline {
                    ContentUnavailableView("You're Offline", systemImage: "wifi.slash", description: Text("Pull down to try again."))
                } else {
                    ContentUnavailableView("Couldn't Load History", systemImage: "exclamationmark.triangle", description: Text("Pull down to try again."))
                }
            } else if !search.isEmpty {
                ContentUnavailableView.search(text: search)
            } else {
                switch kind {
                case .recent:
                    ContentUnavailableView("No Recent Dinners", systemImage: "fork.knife", description: Text("Dinners you plan show up here the day after."))
                case .meals:
                    ContentUnavailableView("No Meals Yet", systemImage: "fork.knife", description: Text("Meals you plan show up here."))
                case .restaurants:
                    ContentUnavailableView("No Restaurants Yet", systemImage: "fork.knife", description: Text("Places you plan to eat out show up here."))
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: kind.prompt)
        .navigationTitle("History")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: model.planVersion) { await load() }
        .refreshable { await load() }
        .sheet(item: $picking) { MealPicker($0) }
    }

    @ViewBuilder
    private func recentSection(_ title: String, _ days: [PlanDay]) -> some View {
        if !days.isEmpty {
            Section(title) {
                ForEach(days) { day in DayRow(day: day) { picking = $0 } }
            }
        }
    }

    private func load() async {
        async let days = model.days(from: DateKey.adding(-14, to: DateKey.make()), count: 14)
        async let recipes: Void = model.loadRecipes()
        async let restaurants: Void = model.loadRestaurants()
        async let history: Void = model.loadHistory()
        // A change to the plan cancels this and starts over
        if let latest = await days, !Task.isCancelled { recent = latest }
        _ = await (recipes, restaurants, history)
        if !Task.isCancelled { isLoading = false }
    }
}

/// Every day one meal was eaten or restaurant visited.
struct HistoryDatesView: View {
    let title: String
    let dates: [String]

    var body: some View {
        List {
            Section(dates.count == 1 ? "1 time" : "\(dates.count) times") {
                ForEach(dates, id: \.self) { date in
                    LabeledContent(HistoryDate.full(date), value: HistoryDate.ago(date))
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
    }
}

enum HistoryDate {
    /// Like "Tue, Dec 22", with the year when it isn't this one.
    static func full(_ key: String) -> String {
        guard let date = DateKey.date(key) else { return key }
        let style = Date.FormatStyle.dateTime.weekday(.abbreviated).month(.abbreviated).day()
        return date.formatted(key.prefix(4) == DateKey.make().prefix(4) ? style : style.year())
    }

    /// Like "Yesterday", "9 days ago" or "3 months ago".
    static func ago(_ key: String) -> String {
        guard let date = DateKey.date(key), let today = DateKey.date(DateKey.make()),
              let days = Calendar(identifier: .gregorian).dateComponents([.day], from: date, to: today).day else { return key }
        let formatter = RelativeDateTimeFormatter()
        formatter.formattingContext = .beginningOfSentence
        formatter.dateTimeStyle = days < 2 ? .named : .numeric
        let amount = switch days {
        case ..<14: DateComponents(day: -days)
        case ..<60: DateComponents(weekOfMonth: -(days / 7))
        case ..<730: DateComponents(month: -(days / 30))
        default: DateComponents(year: -(days / 365))
        }
        return formatter.localizedString(from: amount)
    }
}
