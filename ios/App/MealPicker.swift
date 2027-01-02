import SwiftUI

/// A day to choose dinner for.
struct PickRequest: Identifiable {
    var day: PlanDay
    /// Goes straight to where they're eating out, or what the leftovers are from.
    var asksForDetail = false
    var id: String { day.id }
}

struct MealPicker: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var search = ""
    @State private var path: [Recipe]
    private let day: PlanDay

    init(_ request: PickRequest) {
        day = request.day
        let meal = request.asksForDetail ? request.day.meal?.recipe : nil
        _path = State(initialValue: meal.map { $0.isReal ? [] : [$0] } ?? [])
    }

    private var matches: [Recipe] {
        let recipes = model.recipesForPicking
        return search.isEmpty ? recipes : recipes.filter { $0.title.localizedCaseInsensitiveContains(search) }
    }

    /// When they last had it, so it's easy to choose something they haven't had in a while.
    private func lastEaten(_ recipe: Recipe) -> String {
        guard let dates = model.history(of: recipe) else { return "" }
        return dates.first.map(HistoryDate.ago) ?? "New"
    }

    private var newTitle: String { search.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var canAdd: Bool {
        !newTitle.isEmpty && !model.recipes.contains { $0.title.localizedCaseInsensitiveCompare(newTitle) == .orderedSame }
    }

    var body: some View {
        NavigationStack(path: $path) {
            List {
                if canAdd {
                    Button("Add \u{201C}\(newTitle)\u{201D}", systemImage: "plus") {
                        dismiss()
                        Task { await model.addMeal(named: String(newTitle.prefix(255)), on: day.date) }
                    }
                }
                if day.meal != nil {
                    Button("Clear This Day", role: .destructive) {
                        dismiss()
                        Task { await model.clear(day.date) }
                    }
                }
                ForEach(matches) { recipe in
                    if !recipe.isReal {
                        // Eating out and leftovers have a follow-up question
                        NavigationLink(value: recipe) { PickerRow(title: recipe.title, isFavorite: recipe.isFavorite) }
                    } else {
                        Button { choose(recipe) } label: {
                            PickerRow(title: recipe.title, detail: lastEaten(recipe), isFavorite: recipe.isFavorite)
                        }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .searchable(text: $search, prompt: "Search or add a meal")
            .navigationTitle(DateKey.date(day.date)?.formatted(.dateTime.weekday(.wide).month().day()) ?? "Dinner")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .navigationDestination(for: Recipe.self) { recipe in
                if recipe.isLeftovers == true {
                    LeftoversPicker(day: day, leftovers: recipe) { dismiss() }
                } else {
                    RestaurantPicker(day: day, eatOut: recipe) { dismiss() }
                }
            }
            .task { await model.loadRecipes() }
            .task { await model.loadHistory(quietly: true) }
        }
    }

    private func choose(_ recipe: Recipe) {
        dismiss()
        Task { await model.setMeal(recipe, on: day.date) }
    }
}

private struct PickerRow: View {
    let title: String
    var detail = ""
    let isFavorite: Bool

    var body: some View {
        HStack {
            VStack(alignment: .leading) {
                Text(title).foregroundStyle(Color.primary)
                if !detail.isEmpty { Text(detail).font(.footnote).foregroundStyle(Color.secondary) }
            }
            Spacer()
            if isFavorite {
                Image(systemName: "star.fill").foregroundStyle(Theme.accent).accessibilityLabel("Favorite")
            }
        }
    }
}

/// Where to eat out. Shown inside the meal picker, which `close` puts away.
private struct RestaurantPicker: View {
    @Environment(AppModel.self) private var model
    @State private var search = ""
    let day: PlanDay
    let eatOut: Recipe
    let close: () -> Void

    private var restaurants: [Restaurant] { model.restaurants ?? [] }
    private var matches: [Restaurant] {
        search.isEmpty ? restaurants : restaurants.filter { $0.name.localizedCaseInsensitiveContains(search) }
    }

    private var newName: String { search.trimmingCharacters(in: .whitespacesAndNewlines) }
    /// Not until the list has loaded, or a place that's already saved could be added again.
    private var canAdd: Bool {
        guard let saved = model.restaurants, !newName.isEmpty else { return false }
        return !saved.contains { $0.name.localizedCaseInsensitiveCompare(newName) == .orderedSame }
    }

    var body: some View {
        List {
            if canAdd {
                Button("Add \u{201C}\(newName)\u{201D}", systemImage: "plus") {
                    close()
                    Task { await model.eatOut(eatOut, atNew: String(newName.prefix(255)), on: day.date) }
                }
            }
            if search.isEmpty {
                Section {
                    Button("Decide Later") { choose(nil) }
                } footer: {
                    if model.restaurants?.isEmpty == true { Text("To add a place, type its name in the search field.") }
                }
            }
            ForEach(matches) { restaurant in
                Button { choose(restaurant) } label: {
                    PickerRow(title: restaurant.name, detail: restaurant.cuisine, isFavorite: restaurant.isFavorite)
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search or add a place")
        .navigationTitle("Where To?")
        .navigationBarTitleDisplayMode(.inline)
        .task { await model.loadRestaurants() }
    }

    private func choose(_ restaurant: Restaurant?) {
        close()
        Task { await model.setMeal(eatOut, at: restaurant, on: day.date) }
    }
}

/// Which recent meal the leftovers are from. Shown inside the meal picker, which `close` puts away.
private struct LeftoversPicker: View {
    @Environment(AppModel.self) private var model
    @State private var meals: [(recipe: Recipe, date: String)] = []
    @State private var isLoading = true
    @State private var failed = false
    let day: PlanDay
    let leftovers: Recipe
    let close: () -> Void

    private var note: String {
        if isLoading { return "Loading recent meals\u{2026}" }
        if failed { return "Couldn't load your recent meals." }
        return meals.isEmpty ? "Meals from the past week show up here." : ""
    }

    var body: some View {
        List {
            Section {
                Button("Just Leftovers") { choose(nil) }
            } footer: {
                if !note.isEmpty { Text(note) }
            }
            ForEach(meals, id: \.recipe.id) { meal in
                Button { choose(meal.recipe) } label: {
                    PickerRow(
                        title: meal.recipe.title,
                        detail: DateKey.date(meal.date)?.formatted(.dateTime.weekday(.wide).month().day()) ?? "",
                        isFavorite: meal.recipe.isFavorite
                    )
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background.ignoresSafeArea())
        .navigationTitle("Leftovers of What?")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            let recent = await model.recentMeals(excluding: day.date)
            meals = recent ?? []
            failed = recent == nil
            isLoading = false
        }
    }

    private func choose(_ original: Recipe?) {
        close()
        Task { await model.setMeal(leftovers, leftoversOf: original, on: day.date) }
    }
}
