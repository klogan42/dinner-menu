import SwiftUI

struct PlanView: View {
    @Environment(AppModel.self) private var model
    @State private var pickingFor: PlanDay?

    var body: some View {
        NavigationStack {
            List {
                if model.isOffline { OfflineNote() }
                if let today = model.today {
                    Section { TonightRow(day: today) { pickingFor = today } }
                }
                Section("This Week") {
                    ForEach(model.upcomingDays.filter { $0.id != model.today?.id }) { day in
                        DayRow(day: day) { pickingFor = day }
                    }
                }
            }
            .overlay {
                if model.plan == nil {
                    if model.isOffline {
                        ContentUnavailableView("You're Offline", systemImage: "wifi.slash", description: Text("Pull down to try again."))
                    } else {
                        ProgressView()
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("Dinner")
            .navigationDestination(for: Recipe.self) { RecipeView(recipe: $0) }
            .refreshable { await model.refresh() }
            .sheet(item: $pickingFor) { MealPicker(day: $0) }
        }
    }
}

struct OfflineNote: View {
    var body: some View {
        Label("You're offline. This may be out of date.", systemImage: "wifi.slash")
            .font(.footnote)
            .foregroundStyle(.secondary)
    }
}

private struct TonightRow: View {
    let day: PlanDay
    let onChange: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Tonight").font(.subheadline).foregroundStyle(.secondary)
            if let meal = day.meal {
                Text(meal.title).font(Theme.display(.largeTitle))
                if let note = meal.note { Text(note).foregroundStyle(.secondary) }
            } else {
                Text("Nothing planned").font(Theme.display(.title))
            }
        }
        .padding(.vertical, 6)
        .accessibilityElement(children: .combine)
        if let meal = day.meal, meal.recipe.isReal {
            NavigationLink("View Recipe", value: meal.recipe)
        }
        Button(day.meal == nil ? "Choose Dinner" : "Change Dinner", action: onChange)
    }
}

private struct DayRow: View {
    let day: PlanDay
    let onChange: () -> Void

    var body: some View {
        Group {
            if let meal = day.meal, meal.recipe.isReal {
                NavigationLink(value: meal.recipe) { label }
            } else {
                Button(action: onChange) { label }.buttonStyle(.plain)
            }
        }
        .swipeActions { Button("Change", action: onChange).tint(Theme.accent) }
        .contextMenu { Button("Change Dinner", systemImage: "arrow.triangle.2.circlepath", action: onChange) }
    }

    private var label: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(DateKey.date(day.date)?.formatted(.dateTime.weekday(.abbreviated).day()) ?? day.date)
                .foregroundStyle(.secondary)
                .frame(minWidth: 60, alignment: .leading)
            Text(day.meal?.title ?? "Choose dinner")
                .foregroundStyle(day.meal == nil ? Theme.accent : .primary)
            Spacer()
            if let note = day.meal?.note { Text(note).font(.footnote).foregroundStyle(.secondary) }
        }
        .contentShape(.rect)
    }
}

private struct MealPicker: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var search = ""
    let day: PlanDay

    private var matches: [Recipe] {
        search.isEmpty ? model.recipes : model.recipes.filter { $0.title.localizedCaseInsensitiveContains(search) }
    }

    private var newTitle: String { search.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var canAdd: Bool {
        !newTitle.isEmpty && !model.recipes.contains { $0.title.localizedCaseInsensitiveCompare(newTitle) == .orderedSame }
    }

    var body: some View {
        NavigationStack {
            List {
                if canAdd {
                    Button("Add \u{201C}\(newTitle)\u{201D}", systemImage: "plus") {
                        dismiss()
                        Task { await model.addMeal(named: String(newTitle.prefix(255)), on: day.date) }
                    }
                }
                if day.meal != nil {
                    Button("Clear This Day", role: .destructive) { choose(nil) }
                }
                ForEach(matches) { recipe in
                    Button { choose(recipe) } label: {
                        HStack {
                            Text(recipe.title).foregroundStyle(Color.primary)
                            Spacer()
                            if recipe.isFavorite {
                                Image(systemName: "star.fill").foregroundStyle(Theme.accent).accessibilityLabel("Favorite")
                            }
                        }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .searchable(text: $search, prompt: "Search or add a meal")
            .navigationTitle(DateKey.date(day.date)?.formatted(.dateTime.weekday(.wide).month().day()) ?? "Dinner")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .task { await model.loadRecipes() }
        }
    }

    private func choose(_ recipe: Recipe?) {
        dismiss()
        Task { await model.setMeal(recipe, on: day.date) }
    }
}
