import XCTest

/// Plays files from a real server. Needs LOCAL_SERVER and LOCAL_TOKEN, and a library with Dune: Part Two, The Bear
/// (a short S01E01 and an S01E02), The Matrix and Bullet Train (a Czech version, and an English one with Czech
/// subtitles from the first seconds); skipped without them.
final class LocalMediaTests: XCTestCase {
    private var app: XCUIApplication!

    override func setUpWithError() throws { continueAfterFailure = false }

    private func launch(_ extra: [String] = [], reset: Bool = true) throws {
        let env = ProcessInfo.processInfo.environment
        guard let server = env["LOCAL_SERVER"], let token = env["LOCAL_TOKEN"] else { throw XCTSkip("no server") }
        app = XCUIApplication()
        app.launchArguments = (reset ? ["-resetAll", "-sampleData"] : []) + ["-skipWelcome", "-appearance", "dark", "-pluginServer", server, token] + extra
        app.launch()
    }

    private func shoot(_ name: String) {
        guard let dir = ProcessInfo.processInfo.environment["SHOT_DIR"] else { return }
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: dir).appendingPathComponent("\(name).png"))
    }

    private func wait(_ element: XCUIElement, _ seconds: TimeInterval = 15) { XCTAssertTrue(element.waitForExistence(timeout: seconds), "\(element)") }
    private func text(starting with: String) -> XCUIElement { app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", with)).firstMatch }

    /// The controls hide on their own; a tap brings them back.
    private func closePlayer() {
        let close = app.buttons["Close"].firstMatch
        for _ in 0..<4 where !close.isHittable {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)).tap()
            _ = close.waitForExistence(timeout: 1.5)
        }
        close.tap()
    }

    /// The title in the list; Jump back in above it and the Local tab next door may have it too.
    private func open(_ title: String) {
        let titles = app.staticTexts.matching(identifier: title)
        wait(titles.firstMatch)
        Thread.sleep(forTimeInterval: 1.5)
        titles.allElementsBoundByIndex.last { $0.isHittable }?.tap()
    }

    func testTheLocalTabListsSearchesAndPlaysATitleThatIsntAdded() throws {
        try launch(["-tab", "local-media"])
        wait(app.buttons["Play The Matrix"])
        Thread.sleep(forTimeInterval: 2)
        shoot("local-tab")
        let field = app.textFields.firstMatch
        field.tap()
        field.typeText("matr")
        XCTAssertTrue(app.buttons["Play The Bear"].waitForNonExistence(timeout: 5))
        wait(app.buttons["Play The Matrix"])
        shoot("local-search")
        app.buttons["Play The Matrix"].tap()
        Thread.sleep(forTimeInterval: 8)
        shoot("local-converted")
        closePlayer()
        wait(app.buttons["Play The Matrix"])
        XCTAssertFalse(app.alerts.firstMatch.exists)
    }

    func testAMovieKeepsItsPlace() throws {
        try launch()
        open("Dune: Part Two")
        wait(app.staticTexts["Play"])
        shoot("local-item")
        app.staticTexts["Play"].firstMatch.tap()
        Thread.sleep(forTimeInterval: 10)
        shoot("local-hevc")
        closePlayer()
        wait(text(starting: "Resume at"))
        shoot("local-resume")
        XCTAssertFalse(app.staticTexts["Continue watching"].exists, "the server's file isn't a web page to go back to")
    }

    func testAShowGoesOnToTheNextEpisode() throws {
        try launch()
        open("The Bear")
        wait(app.staticTexts["Play"])
        app.staticTexts["Episodes"].firstMatch.tap()
        wait(text(starting: "S1 E2"))
        shoot("local-episodes")
        app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'S1 E1'")).allElementsBoundByIndex.last?.tap()
        // The first episode lasts 20 seconds; the next one is on screen after it.
        Thread.sleep(forTimeInterval: 34)
        shoot("local-next")
        closePlayer()
        wait(text(starting: "Resume at"))
        shoot("local-after")
        XCTAssertTrue(text(starting: "S1 E2").exists, "picks up in the second episode")
    }

    func testPicksAudioAndSubtitlesAndRemembersThem() throws {
        try launch(["-tab", "local-media"])
        let play = app.buttons["Play Bullet Train"], caption = app.staticTexts["player.caption"]
        wait(play)
        play.tap()
        Thread.sleep(forTimeInterval: 5)
        openTracks()
        shoot("tracks-audio")
        app.buttons["English"].firstMatch.tap()
        Thread.sleep(forTimeInterval: 5)
        openTracks()
        wait(app.buttons["Off"])
        XCTAssertEqual(app.keyboards.count, 0)
        shoot("tracks-subtitles")
        app.buttons.matching(identifier: "Czech").allElementsBoundByIndex.last?.tap()
        wait(caption)
        shoot("tracks-caption")
        closePlayer()

        wait(play)
        play.tap()
        wait(caption)
        XCTAssertFalse(app.alerts.firstMatch.exists)
        closePlayer()
    }

    /// The button hides like the player's controls do.
    private func openTracks() {
        let button = app.buttons["Audio and subtitles"]
        for _ in 0..<4 where !button.isHittable {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.35)).tap()
            _ = button.waitForExistence(timeout: 1.5)
        }
        button.tap()
        wait(app.buttons["English"])
    }

    func testThePosterPlaysOrAsksAndJumpBackInReopensThePlayer() throws {
        try launch(["-grid", "list"])
        open("Dune: Part Two")
        wait(app.staticTexts["Play"])
        let poster = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3))
        poster.tap()
        Thread.sleep(forTimeInterval: 9)
        closePlayer()
        wait(text(starting: "Resume at"))

        try launch(["-grid", "list"], reset: false)
        let jump = app.buttons["Continue watching Dune: Part Two"]
        wait(jump)
        shoot("local-jump")
        jump.tap()
        Thread.sleep(forTimeInterval: 6)
        shoot("local-jumped")
        closePlayer()

        try launch(["-route", "item"], reset: false)
        let resume = text(starting: "Resume at")
        wait(resume)
        let before = resume.label
        resume.tap()
        Thread.sleep(forTimeInterval: 3)
        closePlayer()
        wait(resume)
        XCTAssertGreaterThanOrEqual(resume.label, before, "picks up where it was left")

        try launch(["-route", "settings"], reset: false)
        app.staticTexts["Open on click"].firstMatch.tap()
        wait(app.staticTexts["Ask every time"])
        app.staticTexts["Ask every time"].tap()
        shoot("local-setting")
        try launch(["-route", "item"], reset: false)
        wait(resume)
        poster.tap()
        wait(app.buttons["Play from your server"])
        shoot("local-ask")
        XCTAssertTrue(app.buttons["Open on TMDb"].exists)
    }
}
