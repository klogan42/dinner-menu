import Foundation

/// Chooses meals the same way the website does (client/src/lib/randomize.ts).
enum MealPicking {
    /// Meals eaten or planned this close to today count as recent.
    private static let recentDays = 14
    private static let favoriteWeight = 3.0

    /// How many days each recent date is from today. Dates that aren't in it aren't recent.
    private static func recentDates(around today: String) -> [String: Int] {
        Dictionary(uniqueKeysWithValues: (-recentDays...recentDays).map { (DateKey.adding($0, to: today), abs($0)) })
    }

    /// Best choices first: favorites, then other recipes, with recently eaten ones last.
    /// - Parameter planned: The days each recipe is eaten on, past and to come, by recipe id.
    static func sorted(_ recipes: [Recipe], planned: [String: [String]], today: String) -> [Recipe] {
        let recent = recentDates(around: today)
        func rank(_ recipe: Recipe) -> Int {
            guard recipe.isReal else { return 2 }
            if planned[recipe.id]?.contains(where: { recent[$0] != nil }) == true { return 3 }
            return recipe.isFavorite ? 0 : 1
        }
        let ranks = Dictionary(recipes.map { ($0.id, rank($0)) }, uniquingKeysWith: { first, _ in first })
        return recipes.sorted { a, b in
            let (rankA, rankB) = (ranks[a.id] ?? 0, ranks[b.id] ?? 0)
            guard rankA == rankB else { return rankA < rankB }
            return a.title.localizedStandardCompare(b.title) == .orderedAscending
        }
    }

    /// Picks a recipe for every date: favorites come up more often, and meals eaten or planned within two weeks
    /// are used only when nothing fresher is left. Repeats once every recipe is used.
    /// - Parameters:
    ///   - dates: Days to fill. Meals already on them don't count as recent, since they're being replaced.
    ///   - avoiding: Recipes to use only when nothing else is left.
    static func pick(
        from recipes: [Recipe], for dates: [String], planned: [String: [String]], avoiding: Set<String> = [],
        today: String, random: () -> Double = { .random(in: 0..<1) }
    ) -> [MealChange] {
        let recent = recentDates(around: today)
        let replaced = Set(dates)
        var fresh: [Recipe] = []
        var stale: [(recipe: Recipe, distance: Int)] = []
        for recipe in recipes where recipe.isReal {
            let others = (planned[recipe.id] ?? []).filter { !replaced.contains($0) }
            if avoiding.contains(recipe.id) {
                stale.append((recipe, -1))
            } else if let distance = others.compactMap({ recent[$0] }).min() {
                stale.append((recipe, distance))
            } else {
                fresh.append(recipe)
            }
        }
        let order = shuffled(fresh, random: random) + stale.sorted { $0.distance > $1.distance }.map(\.recipe)
        guard !order.isEmpty else { return [] }
        return dates.enumerated().map { MealChange(date: $1, recipeId: order[$0 % order.count].id) }
    }

    /// Every recipe once, in random order, with favorites tending to come first.
    private static func shuffled(_ recipes: [Recipe], random: () -> Double) -> [Recipe] {
        func weight(_ recipe: Recipe) -> Double { recipe.isFavorite ? favoriteWeight : 1 }
        var pool = recipes
        var result: [Recipe] = []
        while !pool.isEmpty {
            var roll = random() * pool.reduce(0) { $0 + weight($1) }
            let index = pool.firstIndex { roll -= weight($0); return roll < 0 } ?? pool.count - 1
            result.append(pool.remove(at: index))
        }
        return result
    }
}
