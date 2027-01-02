import Foundation
import Observation
import WidgetKit

/// Says what was just done, with a way to take it back.
struct UndoOffer: Identifiable {
    let id = UUID()
    var message: String
    var undo: () async -> Void
}

@MainActor @Observable
final class AppModel {
    private(set) var isSignedIn = TokenStore.token != nil
    /// Set when the plan was started with only a name, so there's no website account behind it.
    private(set) var guest = TokenStore.guest
    /// The website account's name and email. Nil for name-only plans, and until it has loaded.
    private(set) var account: API.Account?
    private(set) var plan = LocalStore.plan
    /// The seven days before today.
    private(set) var lastWeek: [PlanDay] = []
    /// Goes up with every change made here, so screens showing other dates know to load them again.
    private(set) var planVersion = 0
    private(set) var isChangingPlan = false
    private(set) var recipes = LocalStore.recipes
    /// Nil until they've loaded.
    private(set) var restaurants = LocalStore.restaurants
    /// Days each recipe and restaurant was planned, by id. Nil until they've loaded.
    private var recipeDates: [String: [String]]?
    private var restaurantDates: [String: [String]]?
    private(set) var unsentCount = LocalStore.outbox.count
    /// True when the last refresh couldn't reach the server, so what's shown may be old.
    private(set) var isOffline = false
    var errorMessage: String?
    private(set) var undoOffer: UndoOffer?
    /// A name-only plan the server turned down. It's kept until the person says to remove it, since the
    /// token can't be replaced if the server was wrong.
    var rejectedPlan: GuestPlan?

    private var isSyncing = false
    private var syncAgain = false
    private var lastPlanChange: Task<Void, Never>?
    private var togglingFavorites: Set<String> = []

    var today: PlanDay? { plan?.day(DateKey.make()) }
    /// Today onward; a plan saved a few days ago still holds days that have passed.
    var upcomingDays: [PlanDay] { plan?.days.filter { $0.date >= DateKey.make() } ?? [] }

    /// Sends waiting changes, then loads the latest plan.
    func refresh() async {
        guard isSignedIn else { return }
        // One at a time, or an older answer could replace a newer one
        if isSyncing { syncAgain = true; return }
        isSyncing = true
        defer { isSyncing = false }
        repeat {
            syncAgain = false
            do {
                let api = try API.signedIn()
                try await ShoppingOutbox.flush(using: api)
                var latest = try await api.plan()
                guard isSignedIn else { return }
                for action in LocalStore.outbox { latest.apply(action) }
                if latest != plan {
                    let daysChanged = latest.days != plan?.days
                    plan = latest
                    LocalStore.plan = latest
                    if daysChanged { WidgetCenter.shared.reloadAllTimelines() }
                }
                isOffline = false
            } catch {
                handle(error)
            }
            unsentCount = LocalStore.outbox.count
        } while syncAgain
    }

    func loadRecipes() async {
        do {
            let latest = try await API.signedIn().recipes()
            guard isSignedIn else { return }
            show(latest)
        } catch {
            handle(error)
        }
    }

    /// Gets the latest copy of one recipe, in case it was changed on the website or by someone else.
    func reload(_ recipe: Recipe) async {
        guard let latest = try? await API.signedIn().recipe(recipe.id), isSignedIn else { return }
        show(recipes.filter { $0.id != latest.id } + [latest])
    }

    func loadRestaurants() async {
        do {
            let latest = try await API.signedIn().restaurants()
            guard isSignedIn else { return }
            show(latest)
        } catch {
            handle(error)
        }
    }

    /// Only an extra on the plan, so it says nothing when it can't load.
    func loadLastWeek() async {
        guard let days = try? await API.signedIn().plan(from: DateKey.adding(-7, to: DateKey.make())).days, isSignedIn else { return }
        lastWeek = days
    }

    /// Any days in a row, up to 31. Nil if they couldn't be loaded.
    func days(from date: String, count: Int) async -> [PlanDay]? {
        do {
            return try await API.signedIn().plan(from: date, days: count).days
        } catch {
            handle(error)
            return nil
        }
    }

    /// Quietly leaves out the alert when the server can't answer, for screens where history is only an extra.
    func loadHistory(quietly: Bool = false) async {
        do {
            let api = try API.signedIn()
            async let recipes = api.recipeDates()
            async let restaurants = api.restaurantDates()
            let latest = try await (recipes, restaurants)
            guard isSignedIn else { return }
            (recipeDates, restaurantDates) = latest
        } catch APIError.server where quietly {
        } catch {
            handle(error)
        }
    }

    /// The best choices for a day first: favorites, then others, with what was eaten recently last.
    var recipesForPicking: [Recipe] { MealPicking.sorted(recipes, planned: recipeDates ?? [:], today: DateKey.make()) }

    /// True once recipes have loaded and there are none besides the built-in entries.
    var needsRecipes: Bool { !recipes.isEmpty && !recipes.contains(where: \.isReal) }

    /// Every tag on a recipe, in alphabetical order.
    var tagsInUse: [String] {
        Set(recipes.filter(\.isReal).flatMap { $0.tags ?? [] }).sorted { $0.localizedStandardCompare($1) == .orderedAscending }
    }

    /// Not planned in the last 30 days, or any day to come.
    func isOverdue(_ recipe: Recipe) -> Bool { Self.isOverdue(recipeDates?[recipe.id]) }
    func isOverdue(_ restaurant: Restaurant) -> Bool { Self.isOverdue(restaurantDates?[restaurant.id]) }

    private static func isOverdue(_ dates: [String]?) -> Bool {
        guard let latest = dates?.first else { return true }
        return latest <= DateKey.adding(-30, to: DateKey.make())
    }

    /// Days a recipe was eaten, newest first. Nil if they haven't loaded.
    func history(of recipe: Recipe) -> [String]? { Self.past(recipeDates, id: recipe.id) }

    /// Days a restaurant was visited, newest first. Nil if they haven't loaded.
    func history(of restaurant: Restaurant) -> [String]? { Self.past(restaurantDates, id: restaurant.id) }

    /// Leaves out tonight and days still to come, which are only planned. Counting tonight would also hide
    /// the last time they really had it.
    private static func past(_ dates: [String: [String]]?, id: String) -> [String]? {
        guard let dates else { return nil }
        let today = DateKey.make()
        return (dates[id] ?? []).filter { $0 < today }
    }

    /// Favorites first, then by name.
    private func show(_ latest: [Restaurant]) {
        restaurants = latest.sorted {
            ($0.isFavorite ? 0 : 1, $0.name.lowercased()) < ($1.isFavorite ? 0 : 1, $1.name.lowercased())
        }
        LocalStore.restaurants = restaurants
    }

    /// Favorites first, then by name.
    private func show(_ latest: [Recipe]) {
        recipes = latest.sorted {
            ($0.isFavorite ? 0 : 1, $0.title.lowercased()) < ($1.isFavorite ? 0 : 1, $1.title.lowercased())
        }
        LocalStore.recipes = recipes
    }

    // MARK: Recipes

    /// Saves a recipe. Throws so the form can stay open and say what went wrong.
    @discardableResult
    func addRecipe(_ recipe: API.NewRecipe) async throws -> Recipe {
        let saved = try await API.signedIn().createRecipe(recipe)
        show(recipes + [saved])
        return saved
    }

    /// Saves changes to a recipe. Throws so the form can stay open and say what went wrong.
    func updateRecipe(_ id: String, to recipe: API.NewRecipe) async throws {
        let saved = try await API.signedIn().updateRecipe(id, to: recipe)
        show(recipes.filter { $0.id != id } + [saved])
        // The plan and shopping list hold copies of the recipe
        Task { await refresh() }
    }

    /// True while a star is being saved. Editing waits for it, since saving an edit replaces the favorite too.
    func isTogglingFavorite(_ id: String) -> Bool { togglingFavorites.contains(id) }

    func toggleFavorite(_ recipe: Recipe) async {
        // The server flips whatever it has, so a second tap has to wait for the first
        guard togglingFavorites.insert(recipe.id).inserted else { return }
        defer { togglingFavorites.remove(recipe.id) }
        do {
            let saved = try await API.signedIn().toggleFavorite(recipe)
            show(recipes.filter { $0.id != saved.id } + [saved])
        } catch {
            handle(error, offline: "You're offline, so \(recipe.title) wasn't changed.")
        }
    }

    /// Returns whether the recipe is gone.
    func deleteRecipe(_ recipe: Recipe) async -> Bool {
        do {
            let api = try API.signedIn()
            undoOffer = nil
            do {
                let deleted = try await api.deleteRecipe(recipe.id)
                offerRestoring(recipe.title) { try await api.restoreRecipe(recipe.id, deleted: deleted) }
            } catch APIError.server(status: 404, _) {
                // Already deleted, such as on the website
            }
            show(recipes.filter { $0.id != recipe.id })
            // It's off the plan and shopping list now too
            Task { await planChanged() }
            return true
        } catch {
            handle(error, offline: "Couldn't reach the server, so \(recipe.title) may not have been deleted. Check your connection and try again.")
            return false
        }
    }

    /// Adds a few recipes to get going with.
    func addStarterRecipes() async {
        do {
            try await API.signedIn().addStarterRecipes()
            await loadRecipes()
        } catch {
            handle(error, offline: "You're offline, so the recipes weren't added.")
        }
    }

    // MARK: Restaurants

    /// Saves a restaurant. Throws so the form can stay open and say what went wrong.
    @discardableResult
    func addRestaurant(_ restaurant: API.NewRestaurant) async throws -> Restaurant {
        let saved = try await API.signedIn().createRestaurant(restaurant)
        show((restaurants ?? []) + [saved])
        return saved
    }

    /// Saves changes to a restaurant. Throws so the form can stay open and say what went wrong.
    func updateRestaurant(_ id: String, to restaurant: API.NewRestaurant) async throws {
        let saved = try await API.signedIn().updateRestaurant(id, to: restaurant)
        show((restaurants ?? []).filter { $0.id != id } + [saved])
        // The plan shows its name
        Task { await refresh() }
    }

    func toggleFavorite(_ restaurant: Restaurant) async {
        guard togglingFavorites.insert(restaurant.id).inserted else { return }
        defer { togglingFavorites.remove(restaurant.id) }
        do {
            let saved = try await API.signedIn().toggleFavorite(restaurant)
            show((restaurants ?? []).filter { $0.id != saved.id } + [saved])
        } catch {
            handle(error, offline: "You're offline, so \(restaurant.name) wasn't changed.")
        }
    }

    /// Returns whether the restaurant is gone.
    func deleteRestaurant(_ restaurant: Restaurant) async -> Bool {
        do {
            let api = try API.signedIn()
            undoOffer = nil
            do {
                let deleted = try await api.deleteRestaurant(restaurant.id)
                offerRestoring(restaurant.name) { try await api.restoreRestaurant(restaurant.id, deleted: deleted) }
            } catch APIError.server(status: 404, _) {
                // Already deleted, such as on the website
            }
            show((restaurants ?? []).filter { $0.id != restaurant.id })
            Task { await planChanged() }
            return true
        } catch {
            handle(error, offline: "Couldn't reach the server, so \(restaurant.name) may not have been deleted. Check your connection and try again.")
            return false
        }
    }

    private func offerRestoring(_ name: String, _ restore: @escaping () async throws -> Void) {
        undoOffer = UndoOffer(message: "Deleted \u{201C}\(name)\u{201D}.") { [self] in
            do {
                try await restore()
            } catch {
                handle(error, offline: "You're offline, so \(name) wasn't brought back.")
            }
            async let recipes: Void = loadRecipes()
            async let restaurants: Void = loadRestaurants()
            async let plan: Void = planChanged()
            _ = await (recipes, restaurants, plan)
        }
    }

    // MARK: Plan

    /// What to change on the plan. With a message, it can be undone.
    typealias PlanEdit = (changes: [MealChange], undoMessage: String?)

    /// Changes the plan. Runs one at a time, so an undo can't get ahead of what it undoes.
    /// - Parameters:
    ///   - dates: Days the edit needs to know about, which must include the ones it changes if it can be undone.
    ///   - edit: Decides what to change, given what those days hold now.
    func changePlan(knowing dates: [String] = [], _ edit: @escaping ([String: MealEntry]) async throws -> PlanEdit) async {
        let previous = lastPlanChange
        let change = Task {
            await previous?.value
            isChangingPlan = true
            defer { isChangingPlan = false }
            do {
                let api = try API.signedIn()
                let before = try await api.mealHistory(covering: dates)
                let (changes, undoMessage) = try await edit(before)
                guard !changes.isEmpty else { return }
                // Undoing something older would undo this too
                undoOffer = nil
                try await api.setMeals(changes)
                if let undoMessage {
                    let restored = changes.map { MealChange($0.date, like: before[$0.date]) }
                    undoOffer = UndoOffer(message: undoMessage) { [self] in await changePlan { _ in (restored, nil) } }
                }
                await planChanged()
            } catch {
                handle(error, offline: "You're offline, so the plan wasn't changed.")
            }
        }
        lastPlanChange = change
        await change.value
    }

    /// Loads everything a change to the plan shows up in.
    private func planChanged() async {
        planVersion += 1
        await refresh()
        await loadHistory(quietly: true)
    }

    func undo(_ offer: UndoOffer) async {
        dismiss(offer)
        await offer.undo()
    }

    func dismiss(_ offer: UndoOffer) {
        if undoOffer?.id == offer.id { undoOffer = nil }
    }

    /// Saves a recipe with only a name and plans it. The details can be filled in later.
    func addMeal(named title: String, on date: String) async {
        do {
            await setMeal(try await addRecipe(API.NewRecipe(title: title)), on: date)
        } catch {
            handle(error, offline: "You're offline, so \(title) wasn't added.")
        }
    }

    /// Recipes planned in the past week, latest first, each with the last day it was planned. Nil if they
    /// couldn't be loaded. Leaves out the day being changed, since it can't be leftovers of itself.
    func recentMeals(excluding date: String) async -> [(recipe: Recipe, date: String)]? {
        do {
            let days = try await API.signedIn().plan(from: DateKey.adding(-7, to: DateKey.make()), days: 8).days
            var seen = Set<String>()
            return days.sorted { $0.date > $1.date }.compactMap { day in
                guard day.date != date, let recipe = day.meal?.recipe, recipe.isReal, seen.insert(recipe.id).inserted else { return nil }
                return (recipe, day.date)
            }
        } catch {
            handle(error)
            return nil
        }
    }

    /// Saves a new restaurant and plans eating there.
    func eatOut(_ eatOut: Recipe, atNew name: String, on date: String) async {
        do {
            await setMeal(eatOut, at: try await addRestaurant(API.NewRestaurant(name: name)), on: date)
        } catch {
            handle(error, offline: "You're offline, so \(name) wasn't added.")
        }
    }

    // MARK: Shopping

    func update(_ action: ShoppingAction) {
        ShoppingOutbox.add(action)
        plan?.apply(action)
        unsentCount = LocalStore.outbox.count
        Task { await refresh() }
    }

    // MARK: Account

    func startPlan(name: String) async {
        do {
            let guest = try await API().start(name: name)
            let isBackedUp = PlanBackup.save(guest)
            await signIn(token: guest.token, guest: guest)
            if !isBackedUp { errorMessage = "Your plan is ready, but it couldn't be backed up to iCloud Keychain." }
        } catch {
            handle(error, offline: "Couldn't start your plan. Check your connection and try again.")
        }
    }

    func signIn(token: String, guest: GuestPlan? = nil) async {
        LocalStore.clear()
        guard TokenStore.save(token, guest: guest) else {
            errorMessage = "Couldn't save your sign-in on this iPhone."
            return
        }
        self.guest = guest
        isSignedIn = true
        await refresh()
    }

    func signOut() async {
        if let guest, !PlanBackup.save(guest) {
            errorMessage = "Your plan couldn't be saved to the keychain, so you're still signed in. Signing out now would lose it."
            return
        }
        let api = guest == nil ? try? API.signedIn() : nil
        forgetAccount()
        // A name-only plan's token has to keep working, since it's the only way back in
        // Best effort: the token is gone from this phone either way
        try? await api?.signOut()
    }

    func loadAccount() async {
        guard guest == nil, let latest = try? await API.signedIn().account(), isSignedIn else { return }
        account = latest
    }

    func rename(to name: String) async {
        do {
            try await API.signedIn().rename(to: name)
            if var guest {
                guest.name = name
                self.guest = guest
                TokenStore.rename(guest)
                PlanBackup.save(guest)
            } else {
                account?.name = name
            }
        } catch {
            handle(error, offline: "You're offline, so your name wasn't changed.")
        }
    }

    /// Joins or leaves a shared plan, then starts over with what the other plan holds. Throws so the screen
    /// can say what went wrong.
    func switchPlan(_ action: (API) async throws -> Void) async throws {
        let api = try API.signedIn()
        // Waiting shopping changes belong to the plan being left
        try await ShoppingOutbox.flush(using: api)
        try await action(api)
        forgetPlan()
        planVersion += 1
        await refresh()
        await loadRecipes()
    }

    /// Deletes the account on the server, along with its plan unless others share it. A name-only plan goes
    /// from iCloud Keychain too.
    func deleteAccount() async {
        do {
            do {
                try await API.signedIn().deleteAccount()
            } catch APIError.signedOut where guest != nil {
                // Already deleted, such as when the answer to an earlier try got lost
            }
            if let guest { PlanBackup.remove(guest) }
            forgetAccount()
        } catch APIError.signedOut {
            forgetAccount()
            errorMessage = "You were signed out before your account could be deleted. Sign in and try again."
        } catch {
            handle(error, offline: "You're offline, so nothing was deleted.")
        }
    }

    private func forgetAccount() {
        TokenStore.clear()
        isSignedIn = false
        guest = nil
        account = nil
        forgetPlan()
    }

    private func forgetPlan() {
        LocalStore.clear()
        plan = nil
        lastWeek = []
        recipes = []
        restaurants = nil
        recipeDates = nil
        restaurantDates = nil
        undoOffer = nil
        unsentCount = 0
        isOffline = false
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// For changes, which should say that they weren't made.
    private func handle(_ error: Error, offline message: String) {
        if error is APIError { handle(error) } else { errorMessage = message }
    }

    private func handle(_ error: Error) {
        switch error {
        case APIError.signedOut:
            // Make sure there's a copy to come back to before letting go of the token
            if let guest {
                guard PlanBackup.save(guest) else { return isOffline = true }
                rejectedPlan = guest
            }
            forgetAccount()
        case let error as APIError: errorMessage = error.localizedDescription
        case is CancellationError: break
        case let error as URLError where error.code == .cancelled: break
        case is URLError: isOffline = true
        default: errorMessage = "Something went wrong. Please try again."
        }
    }
}
