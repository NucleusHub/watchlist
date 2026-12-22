import XCTest

/// Swiping back works on every pushed page, whatever scrolls sideways on it.
final class BackSwipeTests: XCTestCase {
    private var app: XCUIApplication!
    private var back: XCUIElement { app.buttons["Back"].firstMatch }

    private func launch(_ route: String) {
        app = XCUIApplication()
        app.launchArguments = ["-resetAll", "-skipWelcome", "-sampleData", "-samplePeople", "-route", route]
        app.launch()
        XCTAssertTrue(back.waitForExistence(timeout: 10))
        Thread.sleep(forTimeInterval: 1)
    }

    /// A finger's flick; iOS itself cancels an edge swipe released much slower.
    private func swipeRight(from x: CGFloat, y: CGFloat) {
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y))
        start.press(forDuration: 0.02, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: min(0.98, x + 0.75), dy: y)),
                    withVelocity: 1500, thenHoldForDuration: 0)
    }

    private func assertWentBack(_ message: String) { XCTAssertTrue(back.waitForNonExistence(timeout: 3), message) }

    /// The cast strip, scrolled into view; returns how far down the screen it is.
    private func castStrip() -> CGFloat {
        let person = app.staticTexts["Timothée Chalamet"].firstMatch
        for _ in 0..<5 where !person.exists || person.frame.midY > app.frame.height * 0.8 { app.swipeUp(velocity: .slow) }
        return (person.frame.minY - 40) / app.frame.height
    }

    func testFromTheEdgeOverAStrip() {
        launch("item")
        swipeRight(from: 0.005, y: castStrip())
        assertWentBack("the edge always goes back")
    }

    func testFromTheMiddleOverAStripAtItsStart() {
        launch("item")
        swipeRight(from: 0.2, y: castStrip())
        assertWentBack("nothing to scroll back to, so it goes back")
    }

    func testAScrolledStripScrollsBackButNotFromTheEdge() {
        launch("item")
        let y = castStrip()
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: y)).press(forDuration: 0.02, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: y)))
        Thread.sleep(forTimeInterval: 1)
        swipeRight(from: 0.3, y: y)
        Thread.sleep(forTimeInterval: 1)
        XCTAssertTrue(back.exists, "the strip scrolls back first")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: y)).press(forDuration: 0.02, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: y)))
        Thread.sleep(forTimeInterval: 1)
        swipeRight(from: 0.005, y: y)
        assertWentBack("the edge always goes back")
    }

    func testOnThePagersFirstPage() {
        launch("news")
        swipeRight(from: 0.2, y: 0.6)
        assertWentBack("first page")
    }

    func testOnThePagersLastPageFromTheMiddle() {
        launch("news")
        app.buttons["Everything"].firstMatch.tap()
        Thread.sleep(forTimeInterval: 1)
        swipeRight(from: 0.2, y: 0.6)
        assertWentBack("a pager never keeps the swipe")
    }

    func testOnThePagersLastPageFromTheEdge() {
        launch("news")
        app.buttons["Everything"].firstMatch.tap()
        Thread.sleep(forTimeInterval: 1)
        swipeRight(from: 0.005, y: 0.6)
        assertWentBack("the edge always goes back")
    }
}
