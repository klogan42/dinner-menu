// Safari runs this in the page being shared, so sites that turn away our server still work.
// The same query is in App/PageReader.swift.
var ExtensionPreprocessingJS = {
  run: function (request) {
    request.completionFunction({
      url: document.URL,
      html: Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
        .filter((s) => /"Recipe"/.test(s.textContent))
        .map((s) => s.outerHTML)
        .join("\n")
        .slice(0, 900000),
    });
  },
};
