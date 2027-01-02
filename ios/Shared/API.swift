import Foundation

enum APIError: LocalizedError {
    case signedOut
    case server(status: Int, message: String?)

    var errorDescription: String? {
        switch self {
        case .signedOut: "Please open the app and sign in again."
        case let .server(_, message): message ?? "Something went wrong. Please try again."
        }
    }

    /// Whether the server couldn't open a web page or find a recipe on it.
    var isUnreadablePage: Bool {
        if case .server(status: 422, _) = self { return true }
        return false
    }

    /// Whether sending the same request again could never work.
    var isPermanent: Bool {
        if case let .server(status, _) = self { return (400..<500).contains(status) && status != 408 && status != 429 }
        return false
    }
}

struct API {
    var baseURL = AppConfig.baseURL
    var token: String?

    /// Uses the saved sign-in, or throws if there isn't one.
    static func signedIn() throws -> API {
        guard let token = TokenStore.token else { throw APIError.signedOut }
        return API(token: token)
    }

    // Cookies are off so the token is always what identifies the user
    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.timeoutIntervalForRequest = 20
        return URLSession(configuration: config)
    }()

    private struct Failure: Decodable { var error: String }

    @discardableResult
    private func send(_ method: String, _ path: String, query: [String: String] = [:], body: (any Encodable)? = nil, json: Data? = nil, timeout: TimeInterval? = nil) async throws -> Data {
        var url = baseURL.appending(path: path)
        if !query.isEmpty { url.append(queryItems: query.map { URLQueryItem(name: $0.key, value: $0.value) }) }
        var request = URLRequest(url: url)
        request.httpMethod = method
        if let timeout { request.timeoutInterval = timeout }
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let json = try json ?? body.map({ try JSONEncoder().encode($0) }) {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = json
        }
        let (data, response) = try await Self.session.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 && token != nil { throw APIError.signedOut }
        guard (200..<300).contains(status) else {
            throw APIError.server(status: status, message: (try? JSONDecoder().decode(Failure.self, from: data))?.error)
        }
        return data
    }

    // MARK: Plan

    func plan(from date: String = DateKey.make(), days: Int = 7) async throws -> Plan {
        let data = try await send("GET", "api/plan", query: ["from": date, "days": String(days)])
        return try JSONDecoder().decode(Plan.self, from: data)
    }

    func recipes() async throws -> [Recipe] {
        try JSONDecoder().decode([Recipe].self, from: await send("GET", "api/recipes"))
    }

    /// What the days in every month these dates touch hold, by date. Empty days are left out.
    func mealHistory(covering dates: [String]) async throws -> [String: MealEntry] {
        try await withThrowingTaskGroup(of: [String: MealEntry].self) { group in
            for month in Set(dates.map { $0.prefix(7) }) {
                let parts = month.split(separator: "-").compactMap { Int($0) }
                guard parts.count == 2 else { continue }
                group.addTask {
                    let data = try await send("GET", "api/mealhistory", query: ["year": String(parts[0]), "month": String(parts[1])])
                    return try JSONDecoder().decode([String: MealEntry].self, from: data)
                }
            }
            return try await group.reduce(into: [:]) { $0.merge($1) { first, _ in first } }
        }
    }

    func setMeals(_ changes: [MealChange]) async throws {
        try await send("PUT", "api/mealhistory", body: ["changes": changes])
    }

    /// Every day each recipe was planned, by recipe id, newest first. Includes days still to come.
    func recipeDates() async throws -> [String: [String]] {
        try JSONDecoder().decode([String: [String]].self, from: await send("GET", "api/recipes/cooked"))
    }

    /// Every day each restaurant was planned, by restaurant id, newest first. Includes days still to come.
    func restaurantDates() async throws -> [String: [String]] {
        try JSONDecoder().decode([String: [String]].self, from: await send("GET", "api/restaurants/visits"))
    }

    func updateShopping(_ action: ShoppingAction) async throws {
        try await send("PATCH", "api/shopping-list", body: action)
    }

    // MARK: Recipes

    struct NewRecipe: Codable {
        var title: String
        var description = ""
        var ingredients: [Ingredient] = []
        var steps: [String] = []
        var prepTimeMinutes = 0
        var cookTimeMinutes = 0
        var servings = 4
        var sourceUrl = ""
        // The server clears whatever an update leaves out, so these are always sent back
        var tags: [String]?
        var isFavorite: Bool?
    }

    func recipe(_ id: String) async throws -> Recipe {
        try JSONDecoder().decode(Recipe.self, from: await send("GET", "api/recipes/\(id)"))
    }

    /// Replaces everything in a saved recipe.
    func updateRecipe(_ id: String, to recipe: NewRecipe) async throws -> Recipe {
        try JSONDecoder().decode(Recipe.self, from: await send("PUT", "api/recipes/\(id)", body: recipe))
    }

    /// Also takes it off every day it was planned. Returns what `restoreRecipe` needs to undo that.
    func deleteRecipe(_ id: String) async throws -> Data {
        try await send("DELETE", "api/recipes/\(id)")
    }

    func restoreRecipe(_ id: String, deleted: Data) async throws {
        try await send("POST", "api/recipes/\(id)/restore", json: deleted)
    }

    /// Makes it a favorite, or stops it being one.
    func toggleFavorite(_ recipe: Recipe) async throws -> Recipe {
        try JSONDecoder().decode(Recipe.self, from: await send("PATCH", "api/recipes/\(recipe.id)/favorite"))
    }

    /// Adds a few recipes to a plan that has none.
    func addStarterRecipes() async throws {
        try await send("POST", "api/recipes/seed")
    }

    @discardableResult
    func createRecipe(_ recipe: NewRecipe) async throws -> Recipe {
        try JSONDecoder().decode(Recipe.self, from: await send("POST", "api/recipes", body: recipe))
    }

    /// Reads a recipe from a web page, without saving it. The server opens the page unless its contents are sent too.
    func readRecipe(from url: URL, html: String? = nil) async throws -> NewRecipe {
        var body = ["url": url.absoluteString]
        if let html, !html.isEmpty { body["html"] = html }
        let data = try await send("POST", "api/recipes/import", body: body)
        return try JSONDecoder().decode(NewRecipe.self, from: data)
    }

    struct PhotoReading: Decodable {
        var title, description: String
        var ingredients, steps: [String]
        var prepTimeMinutes, cookTimeMinutes, servings: Int?
    }

    /// Has the server read a recipe from photos with Claude, without saving it. Each page is a JPEG.
    func readRecipe(fromPhotos pages: [Data]) async throws -> PhotoReading {
        let body = ["pages": pages.map { $0.base64EncodedString() }]
        return try JSONDecoder().decode(PhotoReading.self, from: await send("POST", "api/recipes/scan", body: body, timeout: 65))
    }

    /// Splits lines such as "2 cups rice" into amount, unit and name, the same way the website does.
    func parseIngredients(_ text: String) async throws -> [Ingredient] {
        try JSONDecoder().decode([Ingredient].self, from: await send("POST", "api/ingredients/parse", body: ["text": text]))
    }

    // MARK: Restaurants

    /// Every field is sent, as the server clears whatever an update leaves out.
    struct NewRestaurant: Encodable {
        var name: String
        var cuisine = ""
        var rating = 0.0
        var notes = ""
        var isFavorite = false
    }

    func restaurants() async throws -> [Restaurant] {
        try JSONDecoder().decode([Restaurant].self, from: await send("GET", "api/restaurants"))
    }

    func createRestaurant(_ restaurant: NewRestaurant) async throws -> Restaurant {
        try JSONDecoder().decode(Restaurant.self, from: await send("POST", "api/restaurants", body: restaurant))
    }

    func updateRestaurant(_ id: String, to restaurant: NewRestaurant) async throws -> Restaurant {
        try JSONDecoder().decode(Restaurant.self, from: await send("PUT", "api/restaurants/\(id)", body: restaurant))
    }

    /// Days spent there stay as eating out, without a place. Returns what `restoreRestaurant` needs to undo that.
    func deleteRestaurant(_ id: String) async throws -> Data {
        try await send("DELETE", "api/restaurants/\(id)")
    }

    func restoreRestaurant(_ id: String, deleted: Data) async throws {
        try await send("POST", "api/restaurants/\(id)/restore", json: deleted)
    }

    /// Makes it a favorite, or stops it being one.
    func toggleFavorite(_ restaurant: Restaurant) async throws -> Restaurant {
        try JSONDecoder().decode(Restaurant.self, from: await send("PATCH", "api/restaurants/\(restaurant.id)/favorite"))
    }

    // MARK: Account and household

    struct Account: Decodable {
        var name: String?
        var email: String?
    }

    func account() async throws -> Account {
        try JSONDecoder().decode(Account.self, from: await send("GET", "api/account"))
    }

    func rename(to name: String) async throws {
        try await send("PATCH", "api/account", body: ["name": name])
    }

    /// A plan that others share stays with them.
    func deleteAccount() async throws {
        try await send("DELETE", "api/account")
    }

    /// Everyone who shares the plan, this person included.
    func household() async throws -> [HouseholdMember] {
        try JSONDecoder().decode([HouseholdMember].self, from: await send("GET", "api/household"))
    }

    /// Makes a link that lets anyone join for 7 days. The one before it stops working.
    func createInvite() async throws -> URL {
        struct Answer: Decodable { var path: String }
        return baseURL.appending(path: try JSONDecoder().decode(Answer.self, from: await send("POST", "api/household/invite")).path)
    }

    /// Moves this account to the plan the invite is for.
    func joinHousehold(invite: String) async throws {
        try await send("POST", "api/household/join", body: ["token": invite])
    }

    /// Removes someone from the plan, or leaves it when it's this person.
    func removeMember(_ id: String) async throws {
        try await send("DELETE", "api/household/members/\(id)")
    }

    // MARK: Sign-in

    func redeem(code: String, verifier: String) async throws -> String {
        struct Answer: Decodable { var token: String }
        let data = try await send("POST", "api/app/token", body: ["code": code, "verifier": verifier])
        return try JSONDecoder().decode(Answer.self, from: data).token
    }

    /// Starts a new plan with only a name.
    func start(name: String) async throws -> GuestPlan {
        struct Answer: Decodable { var id, token: String }
        let answer = try JSONDecoder().decode(Answer.self, from: await send("POST", "api/app/start", body: ["name": name]))
        return GuestPlan(id: answer.id, name: name, token: answer.token)
    }

    func signOut() async throws {
        try await send("DELETE", "api/app/token")
    }
}

extension API.NewRecipe {
    init(_ recipe: Recipe) {
        self.init(
            title: recipe.title, description: recipe.description, ingredients: recipe.ingredients, steps: recipe.steps,
            prepTimeMinutes: recipe.prepTimeMinutes, cookTimeMinutes: recipe.cookTimeMinutes, servings: recipe.servings,
            sourceUrl: recipe.sourceUrl ?? "", tags: recipe.tags, isFavorite: recipe.isFavorite
        )
    }
}

/// Sends queued shopping changes in order, stopping at the first that can't get through.
enum ShoppingOutbox {
    static func add(_ action: ShoppingAction) {
        LocalStore.outbox.append(action)
        LocalStore.plan?.apply(action)
    }

    static func flush(using api: API) async throws {
        while let action = LocalStore.outbox.first {
            do {
                try await api.updateShopping(action)
            } catch let error as APIError where error.isPermanent {
                // The server will never take this one; drop it so the rest can go
            }
            // Changes may have been added while waiting, but only ever at the end
            if LocalStore.outbox.first == action { LocalStore.outbox.removeFirst() }
        }
    }
}
