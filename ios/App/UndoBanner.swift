import SwiftUI

/// Offers to take back the last change, for a few seconds.
struct UndoBanner: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityVoiceOverEnabled) private var isVoiceOverOn

    var body: some View {
        // Something has to stay in place for the banner to animate in and out of
        VStack {
            if let offer = model.undoOffer {
                HStack(spacing: 12) {
                    Text(offer.message).font(.subheadline).frame(maxWidth: .infinity, alignment: .leading)
                    Button("Undo") { Task { await model.undo(offer) } }.font(.subheadline.bold())
                    Button("Dismiss", systemImage: "xmark") { model.dismiss(offer) }
                        .labelStyle(.iconOnly)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                .padding(14)
                .background(.regularMaterial, in: .rect(cornerRadius: 14))
                .shadow(color: .black.opacity(0.15), radius: 8, y: 2)
                .padding(.horizontal, 16)
                .transition(.move(edge: .bottom).combined(with: .opacity))
                .id(offer.id)
                .task {
                    AccessibilityNotification.Announcement("\(offer.message) Undo is at the bottom of the screen.").post()
                    // Finding the button takes longer with VoiceOver, so it waits to be dismissed
                    if !isVoiceOverOn, (try? await Task.sleep(for: .seconds(10))) != nil { model.dismiss(offer) }
                }
            }
        }
        .animation(.default, value: model.undoOffer?.id)
    }
}
