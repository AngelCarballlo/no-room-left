extends SceneTree

var failures := 0

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures += 1
		printerr(why)

func _initialize() -> void:
	const PATH := "res://scripts/shift.gd"
	if not ResourceLoader.exists(PATH):
		printerr("No through service available")
		quit(1)
		return
	var model = load(PATH).new()
	expect(model.configure(0), "First service starts")
	expect(model.phase()=="unload" and model.stop==2 and model.final_stop()==4, "Three actual stations from Mercado through Muelle to Ribera")
	expect(model.depart() and model.phase()=="load", "Unload while staying at the initial station")
	var loaded: Dictionary = model.snapshot()
	expect(not model.depart() and model.snapshot()==loaded, "Cannot leave waiting riders at initial platform")
	if model.has_method("forecast_board"):
		expect(model.board(3), "First rider boards near the upcoming left platform")
		var one_boarded: Dictionary=model.snapshot()
		expect(model.forecast_board(0,4)==Vector2i(0,1), "Crowding center blocks one next-stop exit")
		expect(model.forecast_board(0,7)==Vector2i(0,0), "Saving center keeps the next exit clear")
		expect(model.forecast_board(0,3)==Vector2i(-1,-1), "Cannot forecast an occupied destination")
		expect(model.snapshot()==one_boarded and model.restore(loaded), "Boarding forecast is pure")
	else:
		expect(false, "No live boarding forecast")

	expect(model.board(3) and model.board(7) and model.depart(), "Board planned passengers and travel to Muelle")
	expect(model.phase()=="unload" and model.depart() and model.stop==3 and model.phase()=="load", "Unload then accept the authored transfer queue")
	var transfer: Dictionary=model.snapshot()
	expect(not model.depart() and model.snapshot()==transfer, "Intermediate queue is mandatory too")
	expect(model.board(5) and model.board(9) and model.depart() and model.stop==4 and model.phase()=="unload", "The whole intermediate queue goes to Ribera")
	expect(model.depart() and model.finished and model.delivered==model.total_passengers(), "Terminal unload completes the whole service")
	expect(model.restore(transfer) and model.snapshot()==transfer and not model.finished, "Undo can restore a non-initial station")
	expect(model.restore(loaded) and model.snapshot()==loaded, "Undo can cross multiple station boundaries")
	if model.has_method("outlook"):
		expect(model.outlook()=={"served":1,"due":8,"platform":1,"platforms":3,"tickets":1,"best_moves":0,"badge":0}, "Show only the actionable service counts before departing")
		expect(model.board(3) and model.board(4) and model.depart(), "A tempting center place is legal, not silently auto-corrected")
		expect(not model.depart(), "Wrong placement really traps the Muelle rider")
		expect(model.move(4,7) and model.depart(), "One relocation is enough to recover the advertised choice")
		expect(model.board(5) and model.board(9) and model.depart() and model.depart(), "Finishing after recovery earns a stamp")
		expect(model.outlook()["served"]==8 and model.outlook()["badge"]==1, "Recoverable completion distinct from the flawless stamp")
		expect(model.restore(loaded) and model.board(3) and model.board(7) and model.depart() and model.depart(), "Return to try an optimal placement")
		expect(model.board(5) and model.board(9) and model.depart() and model.depart(), "Perfect run completes")
		expect(model.outlook()["badge"]==2, "A flawless move count earns the best stamp")
	else:
		expect(false, "HUD cannot show service outcomes yet")

	var pristine: Dictionary=model.snapshot()
	var bad_board: Dictionary=transfer.duplicate(true)
	bad_board["cells"][11]=7
	expect(not model.restore(bad_board) and model.snapshot()==pristine, "A foreign itinerary cannot smuggle a rider into the wrong service")
	var bad_delivered: Dictionary=transfer.duplicate(true)
	bad_delivered["delivered"]-=1
	bad_delivered["score"]-=100
	expect(not model.restore(bad_delivered) and model.snapshot()==pristine, "A wrong issued ticket cannot alter service records")
	var classic:=preload("res://scripts/route.gd").new()
	classic.restart()
	expect(not model.restore(classic.snapshot()) and model.snapshot()==pristine, "Classic checkpoints cannot be read as through services")
	if failures==0:
		print("Through service: staged demand at three real platforms, mandatory boarding and cross-station undo PASS")
	quit(1 if failures else 0)
