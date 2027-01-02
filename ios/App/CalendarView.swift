import SwiftUI

/// Meals on any dates, two weeks or a month at a time.
struct CalendarView: View {
    private enum Span: String, CaseIterable, Identifiable {
        case twoWeeks = "2 Weeks", month = "Month"
        var id: Self { self }
    }

    /// Changes when the days have to be loaded again.
    private struct LoadID: Equatable { var dates: [String], version: Int }

    @Environment(AppModel.self) private var model
    @State private var span = Span.twoWeeks
    /// How far from today: zero is the two weeks or month that today is in.
    @State private var page = 0
    @State private var loaded: [String: PlanDay] = [:]
    @State private var failed = false
    /// The day shown under the month.
    @State private var selected = DateKey.make()
    @State private var picking: PickRequest?

    /// Two weeks start a little before today, so the last few meals show too.
    private var dates: [String] {
        switch span {
        case .twoWeeks:
            return DateKey.days(14, from: page * 14 - 4)
        case .month:
            let calendar = Calendar(identifier: .gregorian)
            guard let thisMonth = calendar.dateInterval(of: .month, for: .now)?.start,
                  let first = calendar.date(byAdding: .month, value: page, to: thisMonth),
                  let length = calendar.range(of: .day, in: .month, for: first)?.count else { return [] }
            return (0..<length).map { DateKey.adding($0, to: DateKey.make(first)) }
        }
    }

    private var title: String {
        guard let first = dates.first.flatMap(DateKey.date), let last = dates.last.flatMap(DateKey.date) else { return "" }
        return span == .month ? first.formatted(.dateTime.month(.wide).year()) : (first..<last).formatted(.interval.month().day().year())
    }

    var body: some View {
        let dates = dates
        List {
            Section {
                Picker("Show", selection: $span) {
                    ForEach(Span.allCases) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
                pager
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
            }
            if failed {
                Label("Couldn't load these meals. Pull down to try again.", systemImage: "exclamationmark.triangle")
                    .foregroundStyle(.secondary)
            } else if span == .twoWeeks {
                Section {
                    ForEach(dates, id: \.self) { date in
                        DayRow(day: day(date)) { picking = $0 }
                            .listRowBackground(date == DateKey.make() ? Theme.accent.opacity(0.15) : nil)
                    }
                }
            } else {
                Section { MonthGrid(dates: dates, days: loaded, selected: $selected) }
                if dates.contains(selected) {
                    Section(DateKey.long(selected)) {
                        DayRow(day: day(selected)) { picking = $0 }
                        if day(selected).meal != nil {
                            Button("Change Dinner") { picking = PickRequest(day: day(selected)) }
                        }
                    }
                }
            }
        }
        .listSectionSpacing(.compact)
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle("Calendar")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if page != 0 {
                ToolbarItem(placement: .primaryAction) { Button("Today") { page = 0 } }
            }
        }
        .onChange(of: span) { page = 0 }
        .onChange(of: dates) { if !dates.contains(selected) { selected = dates.contains(DateKey.make()) ? DateKey.make() : dates.first ?? selected } }
        .task(id: LoadID(dates: dates, version: model.planVersion)) { await load(dates) }
        .refreshable { await load(dates) }
        .sheet(item: $picking) { MealPicker($0) }
    }

    private var pager: some View {
        HStack {
            pageButton("Earlier", "chevron.left") { page -= 1 }
            Text(title).font(.headline).frame(maxWidth: .infinity)
            pageButton("Later", "chevron.right") { page += 1 }
        }
        .buttonStyle(.borderless)
    }

    private func pageButton(_ title: String, _ icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Label(title, systemImage: icon).labelStyle(.iconOnly).frame(width: 44, height: 44).contentShape(.rect)
        }
    }

    private func day(_ date: String) -> PlanDay { loaded[date] ?? PlanDay(date: date) }

    private func load(_ dates: [String]) async {
        guard let first = dates.first else { return }
        let days = await model.days(from: first, count: dates.count)
        // They may have moved on to other dates since
        guard !Task.isCancelled else { return }
        failed = days == nil
        for day in days ?? [] { loaded[day.date] = day }
    }
}

private struct MonthGrid: View {
    let dates: [String]
    let days: [String: PlanDay]
    @Binding var selected: String

    private static let columns = Array(repeating: GridItem(.flexible(), spacing: 2), count: 7)

    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.firstWeekday = Calendar.current.firstWeekday
        return calendar
    }

    /// Squares to leave empty before the 1st.
    private var blanks: Int {
        guard let first = dates.first.flatMap(DateKey.date) else { return 0 }
        return (calendar.component(.weekday, from: first) - calendar.firstWeekday + 7) % 7
    }

    private var weekdays: [String] {
        let symbols = calendar.veryShortStandaloneWeekdaySymbols
        return Array(symbols[(calendar.firstWeekday - 1)...] + symbols[..<(calendar.firstWeekday - 1)])
    }

    var body: some View {
        LazyVGrid(columns: Self.columns, spacing: 2) {
            ForEach(Array(weekdays.enumerated()), id: \.offset) { _, letter in
                Text(letter).font(.caption2).foregroundStyle(.secondary).accessibilityHidden(true)
            }
            ForEach(0..<blanks, id: \.self) { _ in Color.clear }
            ForEach(dates, id: \.self) { date in
                Button { selected = date } label: { cell(date) }.buttonStyle(.plain)
            }
        }
        .padding(.vertical, 4)
        .listRowInsets(EdgeInsets(top: 8, leading: 8, bottom: 8, trailing: 8))
        // Seven columns leave no room for bigger text; the chosen day is shown full size below
        .dynamicTypeSize(...DynamicTypeSize.large)
    }

    private func cell(_ date: String) -> some View {
        let title = days[date]?.meal?.title
        let isToday = date == DateKey.make()
        return VStack(spacing: 2) {
            Text(String(Int(date.suffix(2)) ?? 0))
                .font(.footnote.weight(isToday ? .bold : .regular))
                .foregroundStyle(isToday ? Theme.accent : .primary)
            Text(title ?? " ")
                .font(.system(size: 9))
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .lineLimit(2, reservesSpace: true)
        }
        .padding(.vertical, 4)
        .frame(maxWidth: .infinity)
        .background(date == selected ? Theme.accent.opacity(0.2) : .clear, in: .rect(cornerRadius: 8))
        .contentShape(.rect)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(DateKey.long(date)), \(title ?? "nothing planned")")
        .accessibilityAddTraits(date == selected ? [.isButton, .isSelected] : .isButton)
    }
}
