import Foundation
import Observation
import WidgetKit

@MainActor @Observable
final class AppModel {
    private(set) var isSignedIn = TokenStore.token != nil
    /// Set when the plan was started with only a name, so there's no website account behind it.
    private(set) var guest = TokenStore.guest
    private(set) var plan = LocalStore.plan
    private(set) var recipes: [Recipe] = []
    private(set) var unsentCount = LocalStore.outbox.count
    /// True when the last refresh couldn't reach the server, so what's shown may be old.
    private(set) var isOffline = false
    var errorMessage: String?
    /// A name-only plan the server turned down. It's kept until the person says to remove it, since the
    /// token can't be replaced if the server was wrong.
    var rejectedPlan: GuestPlan?

    private var isSyncing = false
    private var syncAgain = false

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
            recipes = Self.sorted(try await API.signedIn().recipes())
        } catch {
            handle(error)
        }
    }

    /// Favorites first, then by name.
    private static func sorted(_ recipes: [Recipe]) -> [Recipe] {
        recipes.sorted {
            ($0.isFavorite ? 0 : 1, $0.title.lowercased()) < ($1.isFavorite ? 0 : 1, $1.title.lowercased())
        }
    }

    /// Saves a recipe. Throws so the form can stay open and say what went wrong.
    @discardableResult
    func addRecipe(_ recipe: API.NewRecipe) async throws -> Recipe {
        let saved = try await API.signedIn().createRecipe(recipe)
        recipes = Self.sorted(recipes + [saved])
        return saved
    }

    /// Saves changes to a recipe. Throws so the form can stay open and say what went wrong.
    func updateRecipe(_ id: String, to recipe: API.NewRecipe) async throws -> Recipe {
        let saved = try await API.signedIn().updateRecipe(id, to: recipe)
        recipes = Self.sorted(recipes.filter { $0.id != id } + [saved])
        // The plan and shopping list hold copies of the recipe
        Task { await refresh() }
        return saved
    }

    /// Saves a recipe with only a name and plans it. The details can be filled in later.
    func addMeal(named title: String, on date: String) async {
        do {
            await setMeal(try await addRecipe(API.NewRecipe(title: title)), on: date)
        } catch let error as APIError {
            handle(error)
        } catch {
            errorMessage = "You're offline, so \(title) wasn't added."
        }
    }

    func setMeal(_ recipe: Recipe?, on date: String) async {
        do {
            try await API.signedIn().setMeal(recipe?.id, on: date)
            await refresh()
        } catch let error as APIError {
            handle(error)
        } catch {
            errorMessage = "You're offline, so the plan wasn't changed."
        }
    }

    func update(_ action: ShoppingAction) {
        ShoppingOutbox.add(action)
        plan?.apply(action)
        unsentCount = LocalStore.outbox.count
        Task { await refresh() }
    }

    func startPlan(name: String) async {
        do {
            let guest = try await API().start(name: name)
            let isBackedUp = PlanBackup.save(guest)
            await signIn(token: guest.token, guest: guest)
            if !isBackedUp { errorMessage = "Your plan is ready, but it couldn't be backed up to iCloud Keychain." }
        } catch let error as APIError {
            handle(error)
        } catch {
            errorMessage = "Couldn't start your plan. Check your connection and try again."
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

    /// Deletes a name-only plan here, on the server and from iCloud Keychain.
    func deletePlan() async {
        guard let guest else { return }
        do {
            do {
                try await API(token: guest.token).deleteAccount()
            } catch APIError.signedOut {
                // Already deleted, such as when the answer to an earlier try got lost
            }
            PlanBackup.remove(guest)
            forgetAccount()
        } catch let error as APIError {
            handle(error)
        } catch {
            errorMessage = "You're offline, so your plan wasn't deleted."
        }
    }

    private func forgetAccount() {
        TokenStore.clear()
        LocalStore.clear()
        isSignedIn = false
        guest = nil
        plan = nil
        recipes = []
        unsentCount = 0
        isOffline = false
        WidgetCenter.shared.reloadAllTimelines()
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
