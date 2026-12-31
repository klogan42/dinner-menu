import Foundation
// Showing Apple's model a photo needs the iOS 27 SDK, which comes with Swift 6.4
#if canImport(FoundationModels) && compiler(>=6.4)
import FoundationModels

/// Reads a recipe from photos with Apple's on-device model, which is there for handwriting:
/// unlike `RecipeScan` alone, it sees the whole page and knows what a recipe looks like.
@available(iOS 27, macOS 27, *)
enum PhotoModel {
    /// Always the model on the phone. Apple's cloud model is a separate type, and isn't used here.
    private static let model = SystemLanguageModel.default

    static var isAvailable: Bool {
        #if targetEnvironment(simulator)
        false // it says it's available there, but every photo fails
        #else
        model.isAvailable && model.capabilities.contains(.vision)
        #endif
    }

    @Generable
    struct Reading {
        @Guide(description: "The name of the dish, without where it came from")
        var title: String
        @Guide(description: "Each ingredient with its amount, such as \"1/2 cup sugar\"", .maximumCount(100))
        var ingredients: [String]
        @Guide(description: "What to do, one step each, including how to serve it", .maximumCount(50))
        var steps: [String]
        @Guide(description: "How many it serves, or 0 if not written", .range(0...100))
        var servings: Int
        @Guide(description: "Preparation minutes, or 0 if not written", .range(0...10000))
        var prepMinutes: Int
        @Guide(description: "Cooking minutes, or 0 if not written", .range(0...10000))
        var cookMinutes: Int
    }

    /// - Parameter draft: What the text reader made of the same pages.
    static func read(_ pages: [PhotoPage], draft: RecipeScan) async throws -> RecipeScan {
        let session = LanguageModelSession(model: model, instructions: """
            You copy recipes from photos of recipe cards, cookbooks and screenshots, often handwritten.
            Copy only what is written. Never add an ingredient, amount or step that isn't on the page.
            Read amounts with care, especially fractions such as 1/2 and 1/4. A small c after an amount means cup.
            Lines about what to do or how to serve are steps, not ingredients.
            Leave out bullets, stars and boxes drawn around words.
            """)
        // Greedy, so the same photo gives the same recipe. The limit stops it if it starts repeating itself.
        let options = GenerationOptions(samplingMode: .greedy, maximumResponseTokens: 2500)
        let lines = pages.flatMap(\.text).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
        let reading = try await session.respond(generating: Reading.self, options: options) {
            "Copy the recipe in these photos, which are its pages in order."
            for page in pages { Attachment(page.image, orientation: page.orientation) }
            "A simple text reader saw the lines below. It misreads words and amounts and misses lines, so trust the photo over it.\n\(lines.prefix(3000))"
        }.content
        return RecipeScan(reading, draft: draft)
    }
}

@available(iOS 27, macOS 27, *)
extension RecipeScan {
    init(_ reading: PhotoModel.Reading, draft: RecipeScan) {
        func tidy(_ lines: [String]) -> [String] {
            lines.map { $0.split(whereSeparator: \.isNewline).joined(separator: " ").trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        }
        func written(_ number: Int) -> Int? { number > 0 ? number : nil }
        title = tidy([reading.title]).first ?? draft.title
        description = draft.description
        ingredients = tidy(reading.ingredients)
        steps = tidy(reading.steps)
        prepTimeMinutes = written(reading.prepMinutes) ?? draft.prepTimeMinutes
        cookTimeMinutes = written(reading.cookMinutes) ?? draft.cookTimeMinutes
        servings = written(reading.servings) ?? draft.servings
        isReadByModel = true
    }
}
#endif
