import Foundation
import Vision

/// A recipe read from photos. That happens on the phone, unless the person has agreed to send them to Claude.
struct RecipeScan: Equatable {
    var title = ""
    var description = ""
    var ingredients: [String] = []
    var steps: [String] = []
    var prepTimeMinutes: Int?
    var cookTimeMinutes: Int?
    var servings: Int?
    /// Other ways the lines could be read, which can show what a misread word was.
    var otherReadings: [String] = []
    /// Whether an AI model read the photo itself, so it has already weighed up the name.
    var isReadByModel = false
    /// Why a model couldn't read the photos, if one was meant to.
    var problem: String?

    var isEmpty: Bool { ingredients.isEmpty && steps.isEmpty }
    /// Ingredients such as "4 cup oil" or "1½ cup oil", where the amount was probably a smaller fraction like ¼ or ½.
    var doubtful: [String] {
        ingredients.filter { $0.firstMatch(of: #/^(?:[2-9]|\d\s?[½⅓⅔¼¾⅛⅜⅝⅞]|\d\s\d\/\d)\s(?:cup|teaspoon|tablespoon)\b/#) != nil }
    }

    /// Whether Apple's model can read photos on this iPhone, so they never need to be sent anywhere.
    static var canUseAppleModel: Bool {
        #if canImport(FoundationModels) && compiler(>=6.4)
        if #available(iOS 27, macOS 27, *) { return PhotoModel.isAvailable }
        #endif
        return false
    }

    /// Reads one recipe from its pages, in order. Each page is the data of an image file.
    /// - Parameter api: Where to send the photos for Claude to read if this iPhone doesn't have Apple's model.
    ///   Leave it out unless the person has agreed to that.
    static func read(_ pages: [Data], sendingTo api: API? = nil) async throws -> RecipeScan {
        try await Task.detached(priority: .userInitiated) {
            let pages = try pages.map(PhotoPage.init)
            // Whatever goes wrong with a model, there's still this
            var scan = RecipeScan(pages: pages.map { $0.text.compactMap(Line.init) })
            if canUseAppleModel {
                #if canImport(FoundationModels) && compiler(>=6.4)
                if #available(iOS 27, macOS 27, *),
                   let better = try? await PhotoModel.read(pages, draft: scan), !better.isEmpty { return better }
                scan.problem = "Apple's on-device model couldn't read that photo."
                #endif
            } else if let api, !pages.isEmpty {
                do {
                    // Vercel takes 4.5 MB at most, and sending as text adds a third
                    let limit = 3_000_000 / pages.count
                    return RecipeScan(try await api.readRecipe(fromPhotos: pages.compactMap { $0.jpeg(limit: limit) }))
                } catch let error as APIError {
                    if case .signedOut = error { throw error }
                    scan.problem = error.localizedDescription
                } catch {
                    scan.problem = "Couldn't reach Claude."
                }
            }
            return scan
        }.value
    }
}

private extension RecipeScan {
    init(_ reading: API.PhotoReading) {
        title = reading.title
        description = reading.description
        ingredients = reading.ingredients
        steps = reading.steps
        prepTimeMinutes = reading.prepTimeMinutes
        cookTimeMinutes = reading.cookTimeMinutes
        servings = reading.servings
        isReadByModel = true
    }
}

// MARK: - Reading order

/// A line of printed text and where it is on the page, from 0 to 1 with the origin at the top left.
struct Line {
    var text: String
    /// Other ways the text could be read, best first.
    var alternatives: [String] = []
    /// The middle of each end of the line, so a tilted photo can be followed across the page.
    var start: CGPoint
    var end: CGPoint
    var height: Double
    /// Whether a gap, or the top of a column, comes before this line.
    var startsBlock = false
    /// Whether the line above stopped only because it ran out of room.
    var isWrapped = false

    var midY: Double { (start.y + end.y) / 2 }

    init?(_ observation: VNRecognizedTextObservation) {
        let readings = observation.topCandidates(5).map { Self.tidy($0.string) }
        guard let best = readings.first else { return nil }
        func middle(_ a: CGPoint, _ b: CGPoint) -> CGPoint { CGPoint(x: (a.x + b.x) / 2, y: 1 - (a.y + b.y) / 2) }
        text = best
        alternatives = Array(readings.dropFirst())
        start = middle(observation.topLeft, observation.bottomLeft)
        end = middle(observation.topRight, observation.bottomRight)
        height = observation.topLeft.y - observation.bottomLeft.y
        if text.isEmpty { return nil }
    }

    /// Fixes slips that are common in recipes, mostly small fractions read as whole numbers.
    static func tidy(_ text: String) -> String {
        text.replacing(#/^[•·▪◦‣∙●○□☐*–—-]\s*/#, with: "")
            .replacing(#/\s*[(\[|]$/#, with: "") // specks at the end of a line
            .replacing(#/(\d)\s?[Il]b(s?)\b/#) { "\($0.1) lb\($0.2)" } // 1 Ib
            .replacing(#/\bT[o0]sp\b/#, with: "Tbsp")
            .replacing(#/^(\d)([1-9]\/[2-8])(?!\d)/#) { "\($0.1) \($0.2)" } // 11/2 for 1 1/2
            .replacing(#/^(\d)\/([½⅓⅔¼¾⅛⅜⅝⅞])/#) { "\($0.1) \($0.2)" } // 1/½ for 1½
            // "14 cup" for ¼ cup, as fourteen would be "cups"
            .replacing(#/^(?:([13])|[^\d\s])([2-48])(?=\s(?:cup|teaspoon|tablespoon|tsp)\b)/#) { "\($0.1 ?? "1")/\($0.2)" }
            .replacing(#/^34(?=\s(?:lb|pound))/#, with: "3/4")
            // "14 cups" for 1¼ cups, and "212 cups" or "242 cups" for 2½ cups
            .replacing(#/^14(?=\scups\b)/#, with: "1 1/4")
            .replacing(#/^(\d)(\d)([2-48])(?=\s(?:cups?|teaspoons?|tablespoons?|tsp|tbsp)\b)/#.ignoresCase()) {
                "\($0.1) \($0.2 == "3" || ($0.2 == "2" && $0.3 == "3") ? $0.2 : "1")/\($0.3)"
            }
            .trimmingCharacters(in: .whitespaces)
    }

    /// Puts a page's lines in the order a person would read them.
    static func inReadingOrder(_ lines: [Line]) -> [Line] {
        order(joinAmounts(joinLabels(lines.sorted { $0.midY < $1.midY })))
    }

    /// Joins "Serves" to the number set underneath it.
    private static func joinLabels(_ lines: [Line]) -> [Line] {
        var lines = lines
        for label in lines where label.text.wholeMatch(of: #/(?i)(?:prep|cook|bake|total|active)(?:ing|aration)?(?:\s+time)?:?|servings?:?|serves:?|yields?:?/#) != nil {
            guard let below = lines.firstIndex(where: {
                let drop = $0.midY - label.midY
                return drop > 0 && drop < 4 * label.height && abs($0.start.x - label.start.x) < 0.04 && $0.text.first?.isNumber == true
            }), let index = lines.firstIndex(where: { $0.start == label.start && $0.text == label.text }) else { continue }
            lines[index].text = "\(label.text) \(lines[below].text)"
            lines.remove(at: below)
        }
        return lines
    }

    /// Joins an amount to its ingredient when they're set in separate columns, and a step to its number.
    private static func joinAmounts(_ lines: [Line]) -> [Line] {
        var lines = lines
        for amount in lines where amount.text.wholeMatch(of: #/[\d½⅓⅔¼¾⅛⅜⅝⅞][\d\s\/.½⅓⅔¼¾⅛⅜⅝⅞-]*[)]?(?:\s?[A-Za-z]+\.?)?/#) != nil {
            let sameRow = lines.indices.filter {
                lines[$0].start.x >= amount.end.x && abs(lines[$0].start.y - amount.end.y) < 0.6 * max(amount.height, lines[$0].height)
            }
            guard let next = sameRow.min(by: { lines[$0].start.x < lines[$1].start.x }),
                  lines[next].start.x - amount.end.x < 0.2,
                  let index = lines.firstIndex(where: { $0.start == amount.start && $0.text == amount.text }) else { continue }
            lines[next].text = "\(amount.text) \(lines[next].text)"
            lines[next].start = amount.start
            lines.remove(at: index)
        }
        return lines
    }

    /// Reads down each column in turn. Lines that cross the gap, like a title, split the page into bands.
    private static func order(_ lines: [Line]) -> [Line] {
        guard let gap = columnGap(lines) else { return markBlocks(lines) }
        var ordered: [Line] = [], left: [Line] = [], right: [Line] = [], across: [Line] = []
        func finishColumns() { ordered += order(left) + order(right); left = []; right = [] }
        func finishAcross() { ordered += markBlocks(across); across = [] }
        for line in lines {
            if line.end.x <= gap { finishAcross(); left.append(line) }
            else if line.start.x >= gap { finishAcross(); right.append(line) }
            else { finishColumns(); across.append(line) }
        }
        finishColumns()
        finishAcross()
        return ordered
    }

    /// Where the page splits into two columns, if it does.
    private static func columnGap(_ lines: [Line]) -> Double? {
        let options = stride(from: 0.15, through: 0.85, by: 0.01).compactMap { x -> (x: Double, crossing: Int)? in
            let left = lines.filter { $0.end.x <= x }, right = lines.filter { $0.start.x >= x }
            guard left.count >= 3, right.count >= 3 else { return nil }
            // Side by side, not just short lines above indented ones
            let overlap = min(left.last!.midY, right.last!.midY) - max(left[0].midY, right[0].midY)
            guard overlap > 3 * lines[lines.count / 2].height else { return nil }
            return (x, lines.count - left.count - right.count)
        }
        guard let fewest = options.map(\.crossing).min(), fewest <= lines.count / 2 else { return nil }
        let best = options.filter { $0.crossing == fewest }
        return best[best.count / 2].x
    }

    /// Notes where paragraphs begin and which lines carry on from the one above, within one column.
    private static func markBlocks(_ lines: [Line]) -> [Line] {
        guard let first = lines.first else { return [] }
        var lines = lines
        let spacing = zip(lines, lines.dropFirst()).map { $1.start.y - $0.start.y }.sorted()
        // The closest third are lines of the same paragraph or list, unless every line is its own paragraph
        let height = lines.map(\.height).sorted()[lines.count / 2]
        let usual = min(spacing.isEmpty ? first.height : spacing[spacing.count / 3], 1.6 * height)
        let edge = lines.map(\.end.x).max() ?? 1
        lines[0].startsBlock = true
        for i in lines.indices.dropFirst() {
            let above = lines[i - 1], line = lines[i]
            lines[i].startsBlock = line.start.y - above.start.y > 1.35 * usual
            let perCharacter = (line.end.x - line.start.x) / Double(line.text.count)
            let firstWord = Double(line.text.prefix { $0 != " " }.count + 1)
            lines[i].isWrapped = above.end.x + firstWord * perCharacter > edge - perCharacter
        }
        return lines
    }
}

// MARK: - Finding the recipe

extension RecipeScan {
    private enum Part { case top, ingredients, steps, ignored }

    init(pages: [[Line]]) {
        let lines = pages.flatMap(Line.inReadingOrder).filter { !Self.isPageNumber($0.text) }
        let hasHeading = lines.contains { Self.heading($0.text)?.0 == .ingredients }
        var part = Part.top
        var top: [Line] = []

        for var line in lines {
            if let (heading, rest) = Self.heading(line.text) {
                part = heading
                if rest.isEmpty { continue }
                line.text = rest
                line.startsBlock = true
            }
            if part != .ignored, readDetails(line.text) { continue }

            if part == .top, hasHeading, let number = Self.stepNumber(line.text) {
                // The method is printed before the ingredients. The first number may not have been readable.
                part = .steps
                if number == 2, let start = top.lastIndex(where: \.startsBlock), start > 0 {
                    steps = [top[start...].map(\.text).joined(separator: " ")]
                    top.removeSubrange(start...)
                }
            } else if part == .top, !hasHeading, Self.isAmount(line.text) {
                part = .ingredients
                // The list may have started with something that has no amount, like "Bread"
                if !line.startsBlock { Self.takeListStart(from: &top, above: line).forEach { addIngredient($0) } }
            } else if part == .ingredients, Self.isStep(line) {
                part = .steps
            }
            switch part {
            case .top: top.append(line)
            case .ingredients: addIngredient(line)
            case .steps: addStep(line)
            case .ignored: break
            }
        }
        if isEmpty, top.count > 1 { readPlainList(top) } else { readTop(top) }
        otherReadings = lines.flatMap(\.alternatives)
    }

    /// Removes and returns the lines that run straight into the first amount, leaving the title.
    private static func takeListStart(from top: inout [Line], above line: Line) -> [Line] {
        var start: [Line] = []
        while top.count > 1, let last = top.last, last.height < 1.3 * line.height {
            start.insert(top.removeLast(), at: 0)
            if last.startsBlock { break }
        }
        return start
    }

    /// Reads a note with no headings or amounts: a name, then what goes in it, then maybe what to do.
    private mutating func readPlainList(_ lines: [Line]) {
        // Handwriting varies in size, so the first line is the name unless another is much bigger
        let biggest = lines.indices.max { lines[$0].height < lines[$1].height } ?? 0
        let name = lines[biggest].height > 1.5 * lines[0].height ? biggest : 0
        readTop([lines[name]])
        for line in lines[(name + 1)...] {
            if !steps.isEmpty || Self.isStep(line) { addStep(line) } else { addIngredient(line) }
        }
    }

    private static func isPageNumber(_ text: String) -> Bool {
        text.wholeMatch(of: #/\d{3}|\d{1,3}\s+[\p{Lu}\s&']{4,}|[\p{Lu}\s&']{4,}\s+\d{1,3}/#) != nil
    }

    /// Starts with a number, but not a step's number like "1."
    private static func isAmount(_ text: String) -> Bool {
        text.firstMatch(of: #/^[\d½⅓⅔¼¾⅛⅜⅝⅞]/#) != nil && text.firstMatch(of: #/^\d{1,2}[.):]\s/#) == nil
            && text.firstMatch(of: #/^\d+[\/:]\d+[\/:\s]\d/#) == nil // a date or time
    }

    /// The number a step starts with, as in "2. Add the onion" or "2 Add the onion and cook until soft".
    private static func stepNumber(_ text: String) -> Int? {
        guard let match = text.firstMatch(of: #/^(?:[Ss][Tt][Ee][Pp]\s*)?(\d{1,2})([.):]?)\s+\p{Lu}/#),
              !match.2.isEmpty || text.split(separator: " ").count >= 7 else { return nil }
        return Int(match.1)
    }

    /// Tells the first step from an ingredient when there's no heading between them.
    private static func isStep(_ line: Line) -> Bool {
        if stepNumber(line.text) == 1, line.text.firstMatch(of: #/^\D*1[.):]/#) != nil { return true }
        return line.startsBlock && !isAmount(line.text) && line.text.split(separator: " ").count >= 8
    }

    /// The part a heading starts, and any text after it on the same line.
    private static func heading(_ text: String) -> (Part, String)? {
        let known: [(Part, Regex<(Substring, Substring)>)] = [
            (.ingredients, #/(?i)^(?:ingredients|(?:what\s+)?you(?:'|’)?(?:\s?wi)?ll\s+need|what\s+you\s+need)\b\s*(.*)$/#),
            (.steps, #/(?i)^(?:directions?|instructions?|method|procedure|preparation|steps|how\s+to\s+make(?:\s+it)?|cooking\s+instructions)\b\s*(.*)$/#),
            (.ignored, #/(?i)^(?:(?:recipe|cook(?:'|’)?s|chef(?:'|’)?s)?\s*(?:notes?|tips?)|nutrition(?:al)?(?:\s+(?:facts|info|information))?|per\s+serving|equipment|storage)\b\s*(.*)$/#),
        ]
        for (part, pattern) in known {
            guard let rest = text.firstMatch(of: pattern)?.1 else { continue }
            if rest.isEmpty || rest == ":" { return (part, "") }
            // "Method: Heat the oven", but not "Preparation takes ten minutes"
            if rest.hasPrefix(":") { return (part, rest.dropFirst().trimmingCharacters(in: .whitespaces)) }
            if rest.firstMatch(of: #/^\(.*\)$/#) != nil { return (part, "") }
        }
        return nil
    }

    /// Reads times and servings. True when that's all the line holds.
    private mutating func readDetails(_ line: String) -> Bool {
        let text = line.replacing(#/(?i)\b(mins?|hrs?)\./#) { String($0.1) }
        guard text.split(separator: " ").count <= 16 else { return false }
        func minutes(_ label: Regex<Substring>) -> Int? {
            guard let start = text.firstMatch(of: label)?.range.upperBound,
                  let match = text[start...].prefixMatch(of: #/(?i)\s*:?\s*(?:(\d+)\s*(?:hours?|hrs?|h)\b\.?)?\s*(?:and\s+)?(?:(\d+)\s*(?:minutes?|mins?|m)\b)?/#)
            else { return nil }
            let total = (match.1.flatMap { Int($0) } ?? 0) * 60 + (match.2.flatMap { Int($0) } ?? 0)
            return total > 0 && total <= 10000 ? total : nil
        }
        let prep = minutes(#/(?i)\b(?:prep(?:aration)?|active)(?:\s+time)?/#)
        let cook = minutes(#/(?i)\b(?:cook|bake)(?:ing)?(?:\s+time)?/#)
        let total = minutes(#/(?i)\b(?:total|ready\s+in)(?:\s+time)?/#)
        let serves = (text.firstMatch(of: #/(?i)^(?:.*\|\s*)?(?:serves|servings?|yields?|makes)\s*:?\s*(?:about\s+)?(\d{1,3})\b(?!\s*(?:min|hour|hr))/#)?.1
            ?? text.firstMatch(of: #/(?i)(\d{1,3})\s+servings\b/#)?.1).flatMap { Int($0) }
        guard prep != nil || cook != nil || total != nil || serves != nil else { return false }
        // A step can mention a time too: "Cook 5 minutes, then stir"
        guard text.firstMatch(of: #/[.,;]\s+\p{L}|\.$/#) == nil else { return false }

        prepTimeMinutes = prepTimeMinutes ?? prep
        cookTimeMinutes = cookTimeMinutes ?? cook ?? total.map { max($0 - (prepTimeMinutes ?? 0), 0) }
        if let serves, (1...100).contains(serves) { servings = servings ?? serves }
        return true
    }

    /// The title is the biggest text above the ingredients.
    private mutating func readTop(_ lines: [Line]) {
        guard let biggest = lines.max(by: { $0.height < $1.height }), let index = lines.firstIndex(where: { $0.start == biggest.start }) else { return }
        var end = index + 1
        while end < lines.count, !lines[end].startsBlock || lines[end].isWrapped, lines[end].height > 0.8 * biggest.height { end += 1 }
        title = lines[index..<end].map(\.text).joined(separator: " ")
        if title == title.uppercased() { title = title.capitalized }

        let rest = lines[end...].map(\.text).joined(separator: " ")
        if let last = rest.last, ".!?".contains(last) { description = rest }
    }

    private mutating func addIngredient(_ line: Line) {
        let text = line.text
        // "For the sauce:" names a group and isn't something to buy
        if text.hasSuffix(":") || (!Self.isAmount(text) && text.firstMatch(of: #/(?i)^for\s+the\s/#) != nil) { return }
        if let last = ingredients.last, !line.startsBlock, line.isWrapped, !Self.isAmount(text), text.first?.isUppercase != true {
            ingredients[ingredients.count - 1] = Self.join(last, text)
        } else {
            ingredients.append(text)
        }
    }

    private mutating func addStep(_ line: Line) {
        if let match = line.text.firstMatch(of: #/(?i)^(?:step\s*)?(\d{1,2})([.):]?)(?:\s+(.*))?$/#), let number = Int(match.1) {
            let rest = String(match.3 ?? "")
            // Without a dot it has to be the next number, or it's just a line that starts with one
            if !match.2.isEmpty || (number == steps.count + 1 && rest.first?.isLowercase != true) {
                steps.append(rest)
                return
            }
        }
        guard let last = steps.last else { return steps.append(line.text) }
        // A sentence can carry on at the top of the next column or page
        let isNewSentence = ".!?)".contains(last.last ?? " ") || line.text.first?.isLowercase != true
        let isNewParagraph = isNewSentence && (line.startsBlock || !line.isWrapped)
        if last.isEmpty || !isNewParagraph {
            steps[steps.count - 1] = Self.join(last, line.text)
        } else {
            steps.append(line.text)
        }
    }

    private static func join(_ a: String, _ b: String) -> String {
        // A word split across two lines
        if a.hasSuffix("-"), b.first?.isLowercase == true { return a.dropLast() + b }
        return a.isEmpty ? b : "\(a) \(b)"
    }
}
