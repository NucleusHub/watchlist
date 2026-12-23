import XCTest
@testable import Watchlist

/// The sync against a stubbed Watchlist server that keeps what it is sent.
@MainActor
final class CloudSyncTests: XCTestCase {
    private var titles: [String: [String: Any]] = [:]
    private var requests = 0
    private var refusesWrites = false
    /// The account only holds it weakly, as the app does.
    private var sync: CloudSync!

    override func setUp() async throws {
        SyncState.clear()
        NucleusID.urlSession = StubProtocol.session()
        StubProtocol.handler = { request in
            DispatchQueue.main.sync { MainActor.assumeIsolated { self.answer(request) } }
        }
    }

    override func tearDown() async throws {
        StubProtocol.handler = nil
        SyncState.clear()
    }

    private func answer(_ request: URLRequest) -> (Int, Data) {
        requests += 1
        func json(_ value: Any, _ status: Int = 200) -> (Int, Data) { (status, try! JSONSerialization.data(withJSONObject: value)) }
        switch (request.httpMethod!, request.url!.path) {
        case ("GET", "/api/watchlist"): return json(Array(titles.values))
        case ("GET", "/api/watchlist/collections"): return json([])
        case ("POST", "/api/watchlist"):
            if refusesWrites { return json(["error": "busy"], 503) }
            var title = try! JSONSerialization.jsonObject(with: body(of: request)) as! [String: Any]
            title["updatedAt"] = "2026-12-22T10:00:00.000Z"
            titles[title["_id"] as! String] = title
            return json(title)
        case (_, "/api/v1/commands/inbox"): return json(["commands": []])
        default: return json([:])
        }
    }

    private func body(of request: URLRequest) -> Data {
        guard let stream = request.httpBodyStream else { return request.httpBody ?? Data() }
        stream.open()
        defer { stream.close() }
        var data = Data(), buffer = [UInt8](repeating: 0, count: 4096)
        while case let n = stream.read(&buffer, maxLength: buffer.count), n > 0 { data.append(buffer, count: n) }
        return data
    }

    private func signedIn(with title: String) -> (NucleusID, WatchlistStore) {
        let auth = NucleusID(session: NucleusSession(accessToken: "t", refreshToken: "", expiresAt: 4e12,
                                                     user: .init(sub: "u", handle: "h", name: "H", email: nil)))
        let store = WatchlistStore(fileURL: nil, document: WatchlistDocument())
        sync = CloudSync(store: store, auth: auth)
        store.createItem(Item(title: title, type: .movie))
        return (auth, store)
    }

    func testSigningOutCleanEmptiesTheDeviceOnceEverythingIsSent() async {
        let (auth, store) = signedIn(with: "Dune")
        await auth.signOut(clean: true)
        XCTAssertEqual(titles.values.compactMap { $0["title"] as? String }, ["Dune"])
        XCTAssertTrue(store.document.items.isEmpty)
        XCTAssertNil(auth.error)
        XCTAssertFalse(auth.isSignedIn)
    }

    func testSigningOutCleanKeepsWhatCouldNotBeSent() async {
        let (auth, store) = signedIn(with: "Dune")
        refusesWrites = true
        await auth.signOut(clean: true)
        XCTAssertEqual(store.document.items.map(\.title), ["Dune"])
        XCTAssertEqual(auth.error, .keptUnsynced)
        XCTAssertFalse(auth.isSignedIn)
    }

    func testEveryCallerWaitsForTheRepeatedSync() async {
        let (_, store) = signedIn(with: "Dune")
        let sync = self.sync!
        let first = Task { await sync.syncNow() }
        while sync.status != .syncing { await Task.yield() }
        await sync.syncNow()
        let done = requests
        XCTAssertEqual(sync.status, .idle)
        await first.value
        try? await Task.sleep(for: .milliseconds(200))
        XCTAssertEqual(requests, done, "nothing may still be running once syncNow returns")
        XCTAssertEqual(store.document.items.count, 1)
    }

    // MARK: Around it

    func testReplacingFromABackupStillSendsEarlierDeletions() {
        let kept = Item(title: "Kept", type: .movie)
        let current = WatchlistDocument(items: [kept], deleted: ["gone": "2026-12-01T00:00:00.000Z"])
        let next = Backup.replace(current, with: WatchlistDocument(items: [kept]))
        XCTAssertNotNil(next.deleted["gone"])
        XCTAssertNil(next.deleted[kept.id])
    }

    func testSeasonsFetchedForAWatchedShowStartFull() {
        var show = Item(title: "S", type: .show)
        let fetched = [SeasonProgress(seasonNumber: 1, name: "S1", episodeCount: 8, watched: 0)]
        XCTAssertEqual(show.seeded(fetched).map(\.watched), [0])
        show.status = .completed
        XCTAssertEqual(show.seeded(fetched).map(\.watched), [8])
    }
}
