/// The choice to have Claude read recipe photos, for iPhones that can't run Apple's model.
enum PhotoSharing {
    static let key = "sendsPhotosToClaude"
    static let explanation = """
        Claude, an AI made by Anthropic, reads handwriting better than this iPhone can. Photos of recipes are sent \
        through Dinner Table to Anthropic, which may keep them for up to 30 days. Dinner Table doesn't keep them.
        """
}
