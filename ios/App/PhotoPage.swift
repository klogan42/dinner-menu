import CoreImage
import Foundation
import ImageIO
import Vision

/// A photo of a recipe, and which way to turn it so the writing is upright.
struct PhotoPage {
    let image: CGImage
    private(set) var orientation = CGImagePropertyOrientation.up
    /// The text on the page, found by the Vision framework.
    private(set) var text: [VNRecognizedTextObservation] = []

    /// Reads the data of an image file.
    init(_ data: Data) throws {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true, // turned the way the camera was held
            kCGImageSourceThumbnailMaxPixelSize: 4096,
        ]
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { throw CocoaError(.fileReadCorruptFile) }
        self.image = image
        text = try findText()
        // A card lying sideways. Its text can still be read, but not put in order, and it's read better upright.
        let turn = Self.turn(for: text, aspect: Double(image.width) / Double(image.height))
        if turn != .up {
            orientation = turn
            text = try findText()
        }
    }

    /// An upright JPEG to send, no bigger than `limit` bytes if possible. Made from the picture alone, so it doesn't
    /// carry where or when the photo was taken.
    func jpeg(limit: Int) -> Data? {
        var smallest: Data?
        for (side, quality) in [(2200.0, 0.8), (2000, 0.6), (1600, 0.5), (1300, 0.4)] {
            guard let data = jpeg(side: side, quality: quality) else { return nil }
            if data.count <= limit { return data }
            smallest = data
        }
        return smallest
    }

    private func jpeg(side: Double, quality: Double) -> Data? {
        let upright = CIImage(cgImage: image).oriented(orientation)
        let scale = min(1, side / max(upright.extent.width, upright.extent.height))
        let small = upright.transformed(by: CGAffineTransform(scaleX: scale, y: scale), highQualityDownsample: true)
        return CIContext().jpegRepresentation(
            of: small, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!,
            options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): quality]
        )
    }

    private func findText() throws -> [VNRecognizedTextObservation] {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        request.customWords = TitleSuggestion.vocabulary
        try VNImageRequestHandler(cgImage: image, orientation: orientation).perform([request])
        return request.results ?? []
    }

    /// The turn that most of the text needs. Longer lines count for more, as a word or two can be misjudged.
    private static func turn(for text: [VNRecognizedTextObservation], aspect: Double) -> CGImagePropertyOrientation {
        var right = 0.0, left = 0.0, up = 0.0, down = 0.0
        for line in text {
            // Which way the line runs, with y going up the page
            let x = (line.topRight.x - line.topLeft.x) * aspect, y = line.topRight.y - line.topLeft.y
            if abs(x) >= abs(y) {
                if x >= 0 { right += x } else { left -= x }
            } else {
                if y >= 0 { up += y } else { down -= y }
            }
        }
        let most = max(right, left, up, down)
        if most == right { return .up }
        if most == left { return .down }
        return most == down ? .left : .right
    }
}
