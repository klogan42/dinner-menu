import Foundation

/// The ways to change the plan. `AppModel.changePlan` saves them.
extension AppModel {
    /// Plans a recipe for a day. Eating out can say where, and leftovers what they're from.
    func setMeal(_ recipe: Recipe, at restaurant: Restaurant? = nil, leftoversOf original: Recipe? = nil, on date: String) async {
        let change = MealChange(date: date, recipeId: recipe.id, restaurantId: restaurant?.id, leftoversOfId: original?.id)
        await changePlan { _ in ([change], nil) }
    }

    func clear(_ date: String) async {
        await changePlan(knowing: [date]) { _ in ([MealChange(date: date)], "Cleared \(DateKey.long(date)).") }
    }

    /// Randomize, Repeat Last Week and Clear leave locked days alone.
    func setLocked(_ locked: Bool, on date: String) async {
        await changePlan(knowing: [date]) { planned in
            guard let entry = planned[date], entry.recipeId != nil else { return ([], nil) }
            var change = MealChange(date, like: entry)
            change.locked = locked
            return ([change], nil)
        }
    }

    /// Plans a recipe for the first day of the next seven with nothing on it.
    func addToWeek(_ recipe: Recipe) async {
        let week = DateKey.days(7)
        await changePlan(knowing: week) { [self] planned in
            guard let date = week.first(where: { planned[$0]?.recipeId == nil }) else {
                errorMessage = "All of the next 7 days are planned. Clear one first."
                return ([], nil)
            }
            return ([MealChange(date: date, recipeId: recipe.id)], "Planned \(recipe.title) for \(DateKey.long(date)).")
        }
    }

    func randomizeWeek() async {
        let week = DateKey.days(7)
        await changePlan(knowing: week) { [self] planned in
            let dates = week.filter { planned[$0]?.locked != true }
            guard !dates.isEmpty else {
                errorMessage = "Every day is locked. Unlock one to randomize it."
                return ([], nil)
            }
            let locked = week.filter { !dates.contains($0) }.compactMap { planned[$0]?.recipeId }
            return (try await pickMeals(for: dates, avoiding: Set(locked)), "Picked new meals for your week.")
        }
    }

    /// Picks something else for one day of the next seven.
    func randomize(_ date: String) async {
        let week = DateKey.days(7)
        await changePlan(knowing: week) { [self] planned in
            let meals = try await pickMeals(for: [date], avoiding: Set(week.compactMap { planned[$0]?.recipeId }))
            return (meals, "Picked a new meal for \(DateKey.long(date)).")
        }
    }

    private func pickMeals(for dates: [String], avoiding: Set<String>) async throws -> [MealChange] {
        let api = try API.signedIn()
        async let recipes = api.recipes()
        async let planned = api.recipeDates()
        let picks = MealPicking.pick(from: try await recipes, for: dates, planned: try await planned, avoiding: avoiding, today: DateKey.make())
        if picks.isEmpty { errorMessage = "Add a recipe first, then your week can be filled from your recipes." }
        return picks
    }

    /// Whether anything was eaten last week on a weekday that isn't locked this week.
    var canRepeatLastWeek: Bool {
        lastWeek.contains { $0.meal != nil && plan?.day(DateKey.adding(7, to: $0.date))?.meal?.locked != true }
    }

    /// Gives each day what was eaten on the same weekday last week.
    func repeatLastWeek() async {
        let week = DateKey.days(7)
        await changePlan(knowing: DateKey.days(14, from: -7)) { planned in
            let changes: [MealChange] = week.compactMap { date in
                guard planned[date]?.locked != true, let eaten = planned[DateKey.adding(-7, to: date)], eaten.recipeId != nil else { return nil }
                var change = MealChange(date, like: eaten)
                change.locked = false
                return change
            }
            return (changes, "Copied last week's meals.")
        }
    }

    func clearWeek() async {
        let week = DateKey.days(7)
        await changePlan(knowing: week) { planned in
            let dates = week.filter { planned[$0]?.recipeId != nil && planned[$0]?.locked != true }
            return (dates.map { MealChange(date: $0) }, "Cleared the next 7 days.")
        }
    }

    /// Days before today in the current week.
    var earlierThisWeek: [PlanDay] {
        guard let start = Calendar.current.dateInterval(of: .weekOfYear, for: .now)?.start else { return [] }
        return lastWeek.filter { $0.date >= DateKey.make(start) && $0.date < DateKey.make() }
    }
}
