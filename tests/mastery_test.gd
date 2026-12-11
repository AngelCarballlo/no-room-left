extends SceneTree

const Route = preload("res://scripts/route.gd")
var failures := 0

func _initialize() -> void:
	var file := "res://tests/mastery-routes.json"
	if not FileAccess.file_exists(file):
		printerr("No full-run mastery fixtures exist yet")
		quit(1)
		return
	var corpus: Variant = JSON.parse_string(FileAccess.get_file_as_string(file))
	var r := Route.new()
	for id: String in Route.ROUTE_ORDER:
		expect(r.start_route(id),"Route starts: "+id)
		var proof: Array = corpus[id]
		expect(proof.size()==8,"Eight-stop manifest: "+id)
		for turn: Array in proof:
			for action: Array in turn:
				var valid := r.board(int(action[1])) if action[0]=="b" else r.move(int(action[1]),int(action[2]))
				expect(valid,"Each authored action is legal: "+id)
			expect(r.depart(),"Every platform is reachable: "+id)
		expect(r.finished and r.delivered==r.total_passengers() and r.medal()==3 and r.skipped==0,"All passengers and mastery medal: "+id)
		print("%s: %d viajeros, %d movimientos" % [id,r.delivered,r.moves])
	print("Authored route checks: ", "PASS" if failures==0 else "FAILED")
	quit(0 if failures==0 else 1)

func expect(ok: bool, message: String) -> void:
	if not ok:
		printerr("FAIL: ",message)
		failures+=1
