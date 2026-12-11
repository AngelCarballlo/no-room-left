extends SceneTree

var fails := 0

func _initialize() -> void:
	var model = load("res://scripts/shift.gd").new()
	var _ok: bool=model.configure(0)
	var _opened: bool=model.depart()
	var _first: bool=model.board(3,0)
	var before:Dictionary=model.snapshot()
	if not model.has_method("forecast_exit_paths"):
		printerr("FAIL: preview needs real future exit paths, not only a score")
		quit(1)
		return
	var tight:Dictionary=model.forecast_exit_paths(0,4)
	var clear:Dictionary=model.forecast_exit_paths(0,7)
	var tight_blocked:=0
	for path: Array in tight.values():
		if path.is_empty():
			tight_blocked+=1
	expect(tight_blocked==1,"the amber option identifies exactly the actual trapped traveler")
	expect(not clear.is_empty(),"the clear option depicts a real future exit")
	for path: Array in clear.values():
		expect(not path.is_empty(),"the route preview keeps all intended arrivals moving")
	expect(model.forecast_exit_paths(0,10).is_empty(),"impossible placement creates no preview")
	expect(model.snapshot()==before,"drawing a future route consumes no moves or passengers")
	if fails==0:
		print("PASS: preview paths are exact, conditional, and nonmutating")
	quit(0 if fails==0 else 1)

func expect(ok: bool, clue: String) -> void:
	if not ok:
		fails+=1
		printerr("FAIL: ",clue)
