import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Suggests a better name for a scanned recipe when a word in it looks misread.
/// A spelling checker won't do, because misreadings are often real words, like "butted" for "butter".
enum TitleSuggestion {
    /// The corrected title, or nil if nothing looks misread. Asks Apple's model on the phone where there is one,
    /// and otherwise compares the title to a list of cooking words.
    static func suggest(for scan: RecipeScan) async -> String? {
        if scan.isReadByModel { return nil }
        #if canImport(FoundationModels)
        if #available(iOS 26, macOS 26, *), let answer = await askModel(about: scan) {
            return isSameWriting(answer, scan.title) ? nil : answer
        }
        #endif
        return fromWordList(for: scan.title, evidence: scan.otherReadings + scan.ingredients)
    }

    /// Loads Apple's model ahead of time, as that can take a few seconds.
    static func prepare() {
        #if canImport(FoundationModels)
        if #available(iOS 26, macOS 26, *), SystemLanguageModel.default.isAvailable { LanguageModelSession().prewarm() }
        #endif
    }

    // MARK: - Apple's model

    #if canImport(FoundationModels)
    /// The title as the model would write it, or nil if it couldn't help.
    @available(iOS 26, macOS 26, *)
    private static func askModel(about scan: RecipeScan) async -> String? {
        guard !scan.title.isEmpty, SystemLanguageModel.default.isAvailable else { return nil }
        let session = LanguageModelSession(instructions: """
            You proofread recipe names that a phone read from handwriting. Letters are often misread, so a word can \
            become a wrong word that looks similar.
            Use the ingredients to work out what was written. Reply with only the corrected name. Keep the same number \
            of words, and don't make the name fancier. Names of people and of regional or foreign dishes are correct, \
            so copy them exactly.
            Examples:
            Hot Bogs -> Hot Dogs
            Chocolate Cahe -> Chocolate Cake
            Nana's Kugel -> Nana's Kugel
            Hush Puppies -> Hush Puppies
            """)
        var options = GenerationOptions()
        options.temperature = 0
        options.maximumResponseTokens = 100
        let ingredients = scan.ingredients.prefix(20).map { $0.prefix(80) }.joined(separator: ", ")
        let prompt = "Name: \(scan.title.prefix(150))\nIngredients: \(ingredients)"
        guard let reply = try? await session.respond(to: prompt, options: options).content,
              let answer = reply.split(whereSeparator: \.isNewline).first?.trimmingCharacters(in: .whitespaces),
              couldBeMisread(answer, as: scan.title) else { return nil }
        return answer
    }
    #endif

    /// Whether the two are close enough for one to be a misreading of the other. The model sometimes renames the dish.
    static func couldBeMisread(_ answer: String, as title: String) -> Bool {
        let written = letters(answer), read = letters(title)
        return !written.isEmpty && distance(written, read) <= min(max(read.count / 6, 1), 4)
    }

    /// Whether only the spacing, capitals or punctuation differ, which isn't worth asking about.
    static func isSameWriting(_ a: String, _ b: String) -> Bool { letters(a) == letters(b) }

    private static func letters(_ text: String) -> String {
        text.lowercased().filter { $0.isLetter || $0.isNumber }
    }

    // MARK: - Word list

    /// Corrects words that are a letter or so away from a cooking word.
    /// - Parameter evidence: Other text that makes a word likelier, such as the ingredients.
    static func fromWordList(for title: String, evidence: [String] = []) -> String? {
        let likely = Set(evidence.flatMap(words))
        let better = title.replacing(#/\p{L}+(?:['’]\p{L}+)?/#) { match in
            let word = String(match.output)
            guard let fix = correction(of: word.lowercased(), likely: likely) else { return word }
            if word.count > 1, word == word.uppercased() { return fix.uppercased() }
            return word.first?.isUppercase == true ? fix.capitalized : fix
        }
        return better == title ? nil : better
    }

    private static func words(_ text: String) -> [String] {
        text.lowercased().split { !$0.isLetter }.map(String.init)
    }

    private static func correction(of word: String, likely: Set<String>) -> String? {
        guard word.count >= 4, !word.contains(where: { "'’".contains($0) }), !isKnown(word) else { return nil }
        let allowed = word.count >= 8 ? 2 : 1
        return vocabulary.compactMap { known -> (word: String, score: Int)? in
            guard known.count >= 4, abs(known.count - word.count) <= allowed else { return nil }
            let edits = distance(word, known)
            // Short words are close to too many others, as "rich" is to "rice"
            guard edits <= allowed, word.count > 4 || likely.contains(known) else { return nil }
            return (known, edits * 2 - (likely.contains(known) ? 1 : 0))
        }
        .min { $0.score < $1.score }?.word
    }

    private static func isKnown(_ word: String) -> Bool {
        known.contains(word)
            || known.contains(word + "s")
            || (word.hasSuffix("s") && known.contains(String(word.dropLast())))
            || (word.hasSuffix("es") && known.contains(String(word.dropLast(2))))
    }

    /// How many letters to add, remove or change to turn one word into the other.
    private static func distance(_ a: String, _ b: String) -> Int {
        let b = Array(b)
        var row = Array(0...b.count)
        for (i, letter) in a.enumerated() {
            var diagonal = row[0]
            row[0] = i + 1
            for j in b.indices {
                let edits = min(diagonal + (letter == b[j] ? 0 : 1), row[j] + 1, row[j + 1] + 1)
                diagonal = row[j + 1]
                row[j + 1] = edits
            }
        }
        return row[b.count]
    }

    private static let known = Set(vocabulary).union(lookalikes)

    /// Words that belong in recipe names but are a letter away from a cooking word, so they're left alone.
    private static let lookalikes = """
        aunt aunts beach bears better boats brand breaded candied charred creamed crumbed crushed curried dished \
        dutch fresh friend friends grand greet house irish light lightly little loaded lover lovers master melted \
        minted mixed mother night party peppered perfect picked pines place plain plate platter powder quick ready \
        roaster salted sauced sister skinny smashed south spice spiced spring stacked steam stick sticks sunday \
        sunny super sweat three toaster under whipped white winter world buttered buttery chile chiles \
        chilies chilli garlicky herbed lemony limes marsala meaty pastry peppery punch sprout toasted toasty \
        beefy batter better bitter candy crepe crepes dates flank fruity gooey hearty honeyed lemonade minty \
        nutty oniony pasties patty patties peachy plum plums saucy seasoned smoky smokey spiced steamed sugared \
        tender tortellini tostada tostadas whole
        """.split(separator: " ").map(String.init)

    /// Common words in recipe names. Also tells the text reader which words to expect.
    static let vocabulary = """
        butter peanut jelly bread chicken beef pork turkey bacon sausage ham steak lamb veal duck shrimp salmon tuna \
        fish crab lobster scallops clams cod tilapia meat meatball meatballs meatloaf ribs brisket roast roasted \
        ground pulled shredded egg eggs omelet quiche frittata cheese cheesy cheddar mozzarella parmesan ricotta \
        feta cream creamy milk buttermilk yogurt sour soup stew chili chowder bisque broth gumbo jambalaya salad \
        coleslaw slaw sandwich sandwiches burger burgers wrap wraps panini sliders toast pizza pasta spaghetti \
        lasagna macaroni noodle noodles ravioli fettuccine alfredo linguine penne ziti gnocchi carbonara marinara \
        bolognese pesto stroganoff orzo rice risotto pilaf quinoa couscous beans bean lentil lentils chickpea \
        hummus tofu taco tacos burrito burritos enchilada enchiladas quesadilla quesadillas fajita fajitas nachos \
        tamales tortilla salsa guacamole curry masala tikka teriyaki ramen stir fry fried rolls roll casserole \
        skillet bake baked baking grilled smoked braised stuffed glazed crispy crunchy spicy sweet savory tangy \
        sticky homemade classic easy best grandma grandmas favorite slow cooker instant sheet potato potatoes \
        mashed fries hash tomato tomatoes onion onions garlic pepper peppers carrot carrots celery broccoli \
        cauliflower spinach kale cabbage lettuce corn peas zucchini squash butternut pumpkin eggplant mushroom \
        mushrooms asparagus cucumber avocado green brussels sprouts beet beets basil cilantro parsley rosemary \
        thyme oregano ginger cinnamon vanilla nutmeg mustard honey maple syrup sugar brown lemon lime orange apple \
        banana strawberry blueberry raspberry blackberry cranberry cherry peach pear pineapple mango coconut grape \
        raisin raisins berry berries almond walnut pecan cashew nuts chocolate cocoa caramel fudge brownie brownies \
        cookie cookies cake cakes cupcake cupcakes cheesecake shortcake pie pies tart cobbler crisp crumble \
        pudding custard muffin muffins scones biscuit biscuits pancake pancakes waffle waffles french granola \
        oatmeal cereal smoothie donut donuts bagel pretzel pretzels cornbread dumplings pot sauce gravy dressing \
        marinade dip spread stuffing frosting icing jam relish pickles pickled snickerdoodle snickerdoodles \
        gingerbread barbecue buffalo ranch italian mexican greek asian chinese thai indian southern breakfast \
        lunch dinner dessert snack appetizer hot cold black red with and in the
        """.split(separator: " ").map(String.init)
}
