import Foundation

/// Reads and scales ingredient amounts the same way the website does (client/src/lib/amounts.ts).
enum Amount {
    private static let symbols: [Substring: Double] = [
        "½": 1 / 2, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 1 / 4, "¾": 3 / 4, "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8,
    ]
    private static let fractions: [(top: Int, bottom: Int)] = [(1, 2), (1, 3), (2, 3), (1, 4), (3, 4), (1, 8), (3, 8), (5, 8), (7, 8)]

    /// Reads "2", "1.5", "1/2", "1 1/2" or "1½". Nil for anything else.
    static func parse(_ text: String) -> Double? {
        let text = text.trimmingCharacters(in: .whitespaces)
        // Not \d, which takes ½ for a digit
        guard !text.isEmpty, let match = text.wholeMatch(of: #/([0-9]+(?:\.[0-9]+)?)?\s*(?:([0-9]+)\/([0-9]+)|([½⅓⅔¼¾⅛⅜⅝⅞]))?/#) else { return nil }
        let (_, whole, top, bottom, symbol) = match.output
        var value = whole.flatMap { Double($0) } ?? 0
        if let top, let bottom {
            guard let divisor = Double(bottom), divisor != 0 else { return nil }
            // "11/2" is eleven halves, not one and a half
            if let whole, !text.contains(where: \.isWhitespace) { return Double(whole + top).map { $0 / divisor } }
            value += (Double(top) ?? 0) / divisor
        } else if let symbol {
            value += symbols[symbol] ?? 0
        }
        // Nothing sensible is this big, and it wouldn't fit in a whole number
        return value < 1_000_000_000 ? value : nil
    }

    /// Writes a number the way a recipe would, like "1 1/2" for 1.5.
    static func format(_ value: Double) -> String {
        let whole = Int((value + 0.01).rounded(.down))
        let rest = value - Double(whole)
        if abs(rest) <= 0.01 { return String(whole) }
        for (top, bottom) in fractions where abs(rest - Double(top) / Double(bottom)) <= 0.01 {
            return "\(whole > 0 ? "\(whole) " : "")\(top)/\(bottom)"
        }
        return "\((value * 100).rounded() / 100)"
    }

    /// Scales an amount or a range like "2-3". Text such as "a pinch" is returned as it was.
    static func scale(_ text: String, by factor: Double) -> String {
        guard factor != 1 else { return text }
        let parts = text.split(separator: #/\s*[-–]\s*/#, omittingEmptySubsequences: false).map { parse(String($0)) }
        let amounts = parts.compactMap { $0 }
        guard parts.count <= 2, amounts.count == parts.count else { return text }
        return amounts.map { format($0 * factor) }.joined(separator: "–")
    }
}
