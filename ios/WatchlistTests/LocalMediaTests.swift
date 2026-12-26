import NucleusPlugins
import WatchlistPluginKit
import XCTest
@testable import LocalMediaPlugin
@testable import Watchlist

private let origin = URL(string: "https://home.example")!

private func episode(_ season: Int, _ episode: Int) -> LocalEpisode { LocalEpisode(season: season, episode: episode, title: nil, duration: 1200) }

private func local(_ title: String, type: String = "movie", tmdb: Int? = nil, original: String? = nil, added: String? = nil) -> LocalTitle {
    LocalTitle(id: title, type: type, title: title, originalTitle: original, year: nil, tmdbId: tmdb, poster: nil, added: added)
}

private func owned(_ id: String, _ title: String, _ kind: MediaKind = .movie, tmdb: Int? = nil) -> PluginLibraryTitle {
    PluginLibraryTitle(id: id, kind: kind, tmdbID: tmdb, title: title, genres: [], rating: nil, favorite: false, isCompleted: false, finishedAt: nil)
}

@MainActor
final class LocalMediaTests: XCTestCase {
    private var store: WatchlistStore!
    private var navigator: Navigator!
    private var registry: PluginRegistry!
    private var host: AppHost!

    override func setUp() async throws {
        store = WatchlistStore(fileURL: nil, document: WatchlistDocument())
        navigator = Navigator()
        registry = PluginRegistry(app: "watchlist", state: InMemoryPluginStateStore())
        host = AppHost(store: store, navigator: navigator, registry: registry)
    }

    private func show(_ seasons: [Int]) throws -> String {
        var item = Item(title: "Loki", type: .show)
        item.seasonProgress = seasons.enumerated().map { SeasonProgress(seasonNumber: $0.offset + 1, name: "", episodeCount: $0.element, watched: 0) }
        return try XCTUnwrap(store.createItem(item)).id
    }

    func testThePluginContributesATabAPlaySectionAndAPage() {
        registry.install(LocalMediaPlugin())
        XCTAssertEqual(registry.plugins.first?.manifest.name, "Local Media")
        XCTAssertEqual(registry.contributions(to: .homeTabs).map(\.id), ["local-media"])
        XCTAssertEqual(registry.contributions(to: .playSections).map(\.id), ["local-media"])
        XCTAssertEqual(registry.contributions(to: .pages).map(\.id), ["local-title"])
        XCTAssertFalse(registry.contributions(to: .homeTabs)[0].value.isAvailable(host: host), "hidden while signed out")
    }

    // MARK: What to play

    func testAShowPicksUpAtTheSavedEpisodeThenTheFirstUnwatchedOne() {
        let episodes = [episode(0, 1), episode(1, 1), episode(1, 2), episode(2, 1)]
        XCTAssertEqual(PlaybackRules.episodeToPlay(nil, episodes)?.id, .init(season: 1, episode: 1))
        XCTAssertEqual(PlaybackRules.episodeToPlay(PluginProgress(watched: [1: 2]), episodes)?.id, .init(season: 2, episode: 1))
        let saved = PluginProgress(episode: .init(season: 1, episode: 2), resume: .init(position: 60, duration: 1200))
        XCTAssertEqual(PlaybackRules.episodeToPlay(saved, episodes)?.id, .init(season: 1, episode: 2))
        XCTAssertEqual(PlaybackRules.episodeToPlay(PluginProgress(watched: [1: 2, 2: 1]), episodes)?.id, .init(season: 0, episode: 1), "all watched: from the start")
        XCTAssertNil(PlaybackRules.episodeToPlay(nil, []))
        XCTAssertEqual(PlaybackRules.episodeAfter(episodes[2], episodes)?.id, .init(season: 2, episode: 1))
        XCTAssertNil(PlaybackRules.episodeAfter(episodes[3], episodes))
    }

    func testOnlyTheSameFileResumesAndNotFromItsLastMoments() {
        let progress = PluginProgress(episode: .init(season: 1, episode: 2), resume: .init(position: 60, duration: 1200))
        XCTAssertEqual(PlaybackRules.resumeAt(progress, episode(1, 2)), 60)
        XCTAssertEqual(PlaybackRules.resumeAt(progress, episode(1, 1)), 0)
        XCTAssertEqual(PlaybackRules.resumeAt(PluginProgress(resume: .init(position: 1190, duration: 1200)), nil), 0)
        XCTAssertEqual(PlaybackRules.resumeAt(PluginProgress(resume: .init(position: 300, duration: 1200)), nil), 300)
    }

    // MARK: Audio and subtitles

    func testReadsTracksAndStillPlaysFromAnOlderServer() throws {
        let json = #"{"url":"/s","kind":"hls","duration":7280,"subtitlesUrl":"/s/subtitles/","tracks":{"audio":[{"source":"a","index":1,"language":"cs","title":"","channels":2,"version":"CZ"},{"source":"b","index":1,"language":"en","title":"","channels":6,"version":"EN"}],"subtitles":[{"index":2,"language":"cs","title":"","forced":false,"burn":false}],"selected":{"source":"b","audio":1,"subtitle":null}}}"#
        let tracks = try XCTUnwrap(JSONDecoder().decode(LocalStream.self, from: Data(json.utf8)).tracks)
        XCTAssertTrue(tracks.hasChoice)
        XCTAssertEqual(tracks.audio.map(tracks.isPlaying), [false, true])
        XCTAssertNil(tracks.selected.subtitle)
        XCTAssertNil(try JSONDecoder().decode(LocalStream.self, from: Data(#"{"url":"/s","kind":"file","duration":1}"#.utf8)).tracks)
    }

    func testAsksForExactTracksOrLanguages() throws {
        func body(_ request: TrackRequest) throws -> NSDictionary {
            try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(request)) as? NSDictionary)
        }
        XCTAssertEqual(try body(.exact(.init(source: "a", audio: 2, subtitle: nil))), ["source": "a", "audio": 2, "subtitle": NSNull()], "off is said out loud")
        XCTAssertEqual(try body(.languages(.init(audio: "en"))), ["languages": ["audio": "en"]])
        XCTAssertEqual(try body(.version(source: "b", audio: 1, .init(subtitles: "cs"))), ["source": "b", "audio": 1, "languages": ["subtitles": "cs"]])
    }

    func testRemembersLanguages() {
        let defaults = UserDefaults(suiteName: UUID().uuidString)!
        XCTAssertEqual(TrackLanguages.load(defaults), .init())
        TrackLanguages(audio: "en", subtitles: "cs").save(defaults)
        XCTAssertEqual(TrackLanguages.load(defaults), .init(audio: "en", subtitles: "cs"))
    }

    func testNamesTracksByLanguageWithDetailsOnlyWhenNeeded() {
        let rows = TrackRow.rows([("cs", "224kbps", "CZ"), ("en", nil, "EN"), ("en", "Commentary", "EN")], locale: Locale(identifier: "en_US"))
        XCTAssertEqual(rows, [.init(label: "Czech", detail: ""), .init(label: "English", detail: "EN"), .init(label: "English", detail: "EN · Commentary")])
        XCTAssertEqual(TrackRow.rows([("cs", nil, nil)], locale: Locale(identifier: "cs_CZ")).first?.label, "Čeština")
    }

    func testSubtitlesShowAtTheirTime() {
        let vtt = "WEBVTT\r\n\r\nNOTE\r\n\r\n1\r\n00:00:01.500 --> 00:00:03.000 line:90%\r\n<i>Ahoj</i>\r\nTom &amp; Jerry\r\n\r\n01:02.000 --> 01:04.000\r\n{\\an8}Nahoře\r\n\r\nbad --> worse\r\nx"
        let captions = Captions(vtt: vtt)
        XCTAssertEqual(captions.cues.count, 2)
        XCTAssertEqual(captions.text(at: 1.4), "")
        XCTAssertEqual(captions.text(at: 1.5), "Ahoj\nTom & Jerry")
        XCTAssertEqual(captions.text(at: 3), "")
        XCTAssertEqual(captions.text(at: 63), "Nahoře")
    }

    func testKeepsTheMomentBetweenVersionsOfDifferentSpeed() {
        XCTAssertEqual(PlaybackRules.samePlace(3795, from: 7590, to: 7280), 3640, accuracy: 0.01)
        XCTAssertEqual(PlaybackRules.samePlace(100, from: 1000, to: 7280), 100)
        XCTAssertEqual(PlaybackRules.resumeAt(PluginProgress(resume: .init(position: 3795, duration: 7590)), nil, duration: 7280), 3640, accuracy: 0.01)
    }

    // MARK: The library

    func testBrowsingFiltersSearchesAndSorts() {
        let titles = [local("Pelíšky", added: "2026-01-01"), local("Alien 10"), local("Alien 2", added: "2026-02-01"),
                      local("Loki", type: "show"), local("Spirited Away", original: "Sen to Chihiro")]
        XCTAssertEqual(titles.browse().map(\.title), ["Alien 2", "Alien 10", "Loki", "Pelíšky", "Spirited Away"])
        XCTAssertEqual(titles.browse(.shows).map(\.title), ["Loki"])
        XCTAssertEqual(titles.browse(query: " pelis").map(\.title), ["Pelíšky"])
        XCTAssertEqual(titles.browse(query: "chihiro").map(\.title), ["Spirited Away"])
        XCTAssertEqual(titles.browse(.movies, sort: .added).prefix(2).map(\.title), ["Alien 2", "Pelíšky"])
    }

    func testPairsTitlesWithTheWatchlist() {
        let index = LibraryIndex([owned("a", "Dune", tmdb: 1), owned("b", "Pár pařmenů"), owned("c", "Loki", .show, tmdb: 9)])
        XCTAssertEqual(index.match(local("Whatever", tmdb: 1))?.id, "a")
        XCTAssertNil(index.match(local("Dune", tmdb: 2)), "a remake with the same name")
        XCTAssertEqual(index.match(local("Dune"))?.id, "a")
        XCTAssertEqual(index.match(local("Par Parmenu", tmdb: 5))?.id, "b")
        XCTAssertNil(index.match(local("Loki", type: "movie")))
    }

    func testTheTabHidesOnlyWhenTheServerHasNothing() {
        let defaults = UserDefaults(suiteName: UUID().uuidString)!
        let library = LocalLibrary(defaults: defaults)
        XCTAssertFalse(library.isAvailable)
        library.take([local("Dune")])
        XCTAssertTrue(LocalLibrary(defaults: defaults).isAvailable, "remembered")
        library.failed(PluginServerError(status: 502, code: "unreachable"))
        XCTAssertTrue(library.isAvailable)
        XCTAssertTrue(library.offline)
        XCTAssertEqual(library.titles.count, 1, "keeps what it knew")
        library.failed(PluginServerError(status: 404, code: "not_configured"))
        XCTAssertFalse(library.isAvailable)
    }

    func testReadsWhatTheServerSends() throws {
        let json = #"[{"id":"a1","type":"show","title":"Loki","originalTitle":null,"year":2021,"tmdbId":84958,"poster":"t","added":"2026-01-01T00:00:00Z"},{"id":"a2","type":"movie","title":"X"}]"#
        let titles = try JSONDecoder().decode([LocalTitle].self, from: Data(json.utf8))
        XCTAssertEqual(titles.map(\.kind), [.show, .movie])
        let match = try JSONDecoder().decode(LocalMatch.self, from: Data(#"{"available":false}"#.utf8))
        XCTAssertFalse(match.available)
    }

    // MARK: Progress in the app

    func testLinksMatchTheOnesTheWebSaves() {
        XCTAssertEqual(LocalLink.url(origin: origin, itemID: "ab", episode: .init(season: 1, episode: 2)), "https://home.example/watchlist/?item=ab&play=s1e2")
        XCTAssertEqual(LocalLink.parse("https://home.example/watchlist/?item=ab&play=s1e2")?.episode, .init(season: 1, episode: 2))
        XCTAssertNotNil(LocalLink.parse("https://home.example/watchlist/?item=ab&play=movie"))
        for other in ["https://example.com/watch", "https://home.example/watchlist/?item=ab", "https://home.example/watchlist/?item=ab&play=x"] {
            XCTAssertNil(LocalLink.parse(other))
        }
    }

    func testSavedTimeReplacesTheWebPageAndComesBackAsProgress() throws {
        let id = try show([6, 6])
        store.updateItem(id) { $0.lastPage = "https://example.com/watch" }
        store.savePlayback(id, Playback(url: LocalLink.url(origin: origin, itemID: id, episode: .init(season: 1, episode: 3)), position: 300, duration: 3000))
        let item = try XCTUnwrap(store.item(id))
        XCTAssertNil(item.lastPage)
        XCTAssertEqual(item.status, .watching)
        XCTAssertNotNil(item.lastWatchedAt)
        XCTAssertEqual(host.progress(of: id)?.episode, .init(season: 1, episode: 3))
        XCTAssertEqual(host.progress(of: id)?.resume?.position, 300)

        store.updateItem(id) { $0.playback = Playback(url: "https://example.com/watch", position: 5, duration: 10) }
        XCTAssertNil(host.progress(of: id)?.resume, "time on a website isn't time in a file")
    }

    func testAFinishedEpisodeCountsUpAndNeverBack() throws {
        let id = try show([2, 1])
        host.markWatched(id, episode: .init(season: 1, episode: 2))
        XCTAssertEqual(host.progress(of: id)?.watched, [1: 2, 2: 0])
        host.markWatched(id, episode: .init(season: 1, episode: 1))
        XCTAssertEqual(host.progress(of: id)?.watched[1], 2)
        XCTAssertEqual(store.item(id)?.status, .watching)
        host.markWatched(id, episode: .init(season: 2, episode: 1))
        XCTAssertEqual(store.item(id)?.status, .completed)
        XCTAssertNil(store.item(id)?.playback)
    }

    func testSignedOutPluginsCantReachAServer() async {
        do {
            _ = try await host.server("local-media", "/titles", method: "GET", query: [:], body: nil)
            XCTFail("no server to ask")
        } catch { XCTAssertNil(host.serverURL) }
    }

    // MARK: The setting

    func testADeviceThatNeverChoseTakesTheServersOpenSetting() {
        let server: [String: JSONValue] = ["localOpen": "ask"]
        XCTAssertNil(WatchlistAPI.settingsBody(WatchlistSettings.empty.raw)["localOpen"])
        var settings = WatchlistAPI.settings(applying: server, to: .empty)
        XCTAssertEqual(settings.localOpen, .ask)
        settings.localOpen = .play
        XCTAssertEqual(WatchlistAPI.settingsBody(settings.raw)["localOpen"], "play")

        var book = SyncBook()
        book.settingsHash = WatchlistAPI.settingsHash(WatchlistSettings.empty.raw)
        XCTAssertEqual(WatchlistAPI.plan(local: WatchlistDocument(), server: ServerSnapshot(settings: server), book: book).settings, .pull)
    }
}
