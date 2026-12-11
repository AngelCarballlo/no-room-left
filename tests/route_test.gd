extends SceneTree

const Route = preload("res://scripts/route.gd")
var failures := 0

func expect(ok: bool, message: String) -> void:
	if not ok:
		printerr("FAIL: ", message)
		failures += 1

func _initialize() -> void:
	var r := Route.new()
	r.restart()
	expect(r.cells.size() == 12 and r.waiting.size() == 3, "Depot starts with twelve cells and three riders to board")
	if r.waiting.size() != 3:
		quit(1)
		return
	expect(not r.board(-1) and not r.board(12), "Out of bounds taps never board")
	expect(r.board(0) and r.board(1) and r.board(2), "Queue boards in order into three free seats")
	var first: int = r.cells[0]
	expect(first == 2, "First rider plans to leave at Mercado, stop three")
	expect(not r.move(0, 1) and not r.move(8, 10), "Cannot overwrite a rider or select an empty cell")
	expect(r.move(0, 10) and r.cells[10] == 2 and r.cells[0] == -1, "Move preserves destination and clears source")
	expect(r.depart() and r.stop == 1, "Unblocked door opens next stop")
	expect(r.depart() and r.stop == 2, "The same input advances from Paseo to Mercado")
	r.cells = [4, 4, 4, 4, 2, 4, 4, 4, 4, -1, -1, -1]
	expect(r.blocked() == 1, "Market rider surrounded on all four sides cannot leave")
	var before := r.snapshot()
	expect(not r.depart() and r.snapshot() == before, "Blocked departure never advances, removes riders or changes score")
	expect(r.move(4, 3) == false, "Cannot solve by overwriting a blocked doorway")
	expect(r.move(3, 11) and r.blocked() == 0, "One adjacent empty door opens a valid path")
	expect(r.depart() and r.delivered == 1 and r.score > 0 and not r.cells.has(2), "Successful departure removes due riders and adds score, exactly once")
	var restore := Route.new()
	expect(restore.restore(JSON.parse_string(JSON.stringify(r.snapshot()))) and restore.snapshot() == r.snapshot(), "A current route survives a JSON-shaped snapshot round trip")
	var malformed := r.snapshot()
	malformed["v"] = 99
	var stable := restore.snapshot()
	expect(not restore.restore(malformed) and restore.snapshot() == stable, "Unknown save version is rejected without partial writes")
	for i in range(5):
		# Position dependency is covered above; empty remaining test carriage advances deterministically.
		for j in range(12): r.cells[j] = -1
		expect(r.depart(), "Open station depart succeeds")
	expect(r.finished and r.stop == 7 and not r.depart() and not r.board(0), "Eighth stop finishes, subsequent taps cannot affect score or route")
	r.restart()
	expect(r.stop == 0 and r.score == 0 and r.delivered == 0 and not r.finished and r.waiting.size() == 3, "Replay clears active state and starts the same authored route")
	r.start_route("ribera")
	r.stop=2
	expect(r.boarding_door(0)==5 and r.boarding_door(11)==8,"Right-only platform anchors even seats on the opposite side")
	r.start_route("cumbre")
	r.stop=2
	expect(r.boarding_door(2)==3 and r.boarding_door(11)==6,"Left-only platform anchors both front and rear arrivals")
	expect(r.boarding_door(-1)==-1 and r.boarding_door(12)==-1,"Invalid seats have no entry point")
	print("Route checks: ", "PASS" if failures == 0 else str(failures) + " FAILED")
	quit(0 if failures == 0 else 1)
