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
    private func send(_ method: String, _ path: String, query: [String: String] = [:], body: (any Encodable)? = nil, timeout: TimeInterval? = nil) async throws -> Data {
        var url = baseURL.appending(path: path)
        if !query.isEmpty { url.append(queryItems: query.map { URLQueryItem(name: $0.key, value: $0.value) }) }
        var request = URLRequest(url: url)
        request.httpMethod = method
        if let timeout { request.timeoutInterval = timeout }
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(body)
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

    func plan(from date: Date = .now, days: Int = 7) async throws -> Plan {
        let data = try await send("GET", "api/plan", query: ["from": DateKey.make(date), "days": String(days)])
        return try JSONDecoder().decode(Plan.self, from: data)
    }

    func recipes() async throws -> [Recipe] {
        try JSONDecoder().decode([Recipe].self, from: await send("GET", "api/recipes"))
    }

    private struct MealChange: Encodable {
        var date: String
        var recipeId: String?

        // The server tells "clear this day" (null) apart from a missing field
        func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(date, forKey: .date)
            try c.encode(recipeId, forKey: .recipeId)
        }
        enum CodingKeys: String, CodingKey { case date, recipeId }
    }

    /// Plans a recipe for a day, or clears the day when it's nil.
    func setMeal(_ recipeId: String?, on date: String) async throws {
        try await send("PUT", "api/mealhistory", body: ["changes": [MealChange(date: date, recipeId: recipeId)]])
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
        // Not shown in the app. The server clears whatever an update leaves out, so these are sent back as they were.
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

    func deleteAccount() async throws {
        try await send("DELETE", "api/account")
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
