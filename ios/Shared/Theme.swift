import SwiftUI

enum Theme {
    static let accent = Color("AccentColor")
    static let background = Color("Background")
    static func display(_ style: Font.TextStyle) -> Font { .system(style, design: .serif, weight: .semibold) }
}
