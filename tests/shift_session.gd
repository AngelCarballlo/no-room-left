extends SceneTree

const Shift=preload("res://scripts/shift.gd")
const Scene=preload("res://main.tscn")
var failed := 0

func _initialize() -> void:
	exercise.call_deferred()

func expect(ok: bool, why: String) -> void:
	if not ok:
		failed+=1
		printerr(why)

func launch() -> Control:
	var game:=Scene.instantiate() as Control
	root.add_child(game)
	return game

func alter(game: Control, change: Callable) -> void:
	var save_file: String=game.SAVE_FILE
	var data: Dictionary=JSON.parse_string(FileAccess.get_file_as_string(save_file))
	change.call(data)
	var file:=FileAccess.open(save_file,FileAccess.WRITE)
	file.store_string(JSON.stringify(data))
	file.close()

func exercise() -> void:
	var scratch:=OS.get_environment("XDG_DATA_HOME")
	if scratch.is_empty() or not ProjectSettings.globalize_path("user://").begins_with(scratch.path_join("godot/app_userdata")+"/"):
		printerr("Run shift_session in an isolated XDG_DATA_HOME")
		quit(2)
		return
	var game:=launch()
	expect(game.route is Shift and game.route.job_id==0,"Fresh session starts at the first service")
	game._leave_dispatch()
	game._tap(4)
	var classic: Dictionary=game.route.snapshot()
	game._choose_shift(0)
	game.reduced=true
	game._depart()
	game.selected_queue=0
	game._tap(3)
	game.selected_queue=0
	game._tap(4)
	var forecast_board: Dictionary=game.route.snapshot()
	game._depart()
	var blocked: Dictionary=game.route.snapshot()
	expect(game.route.stop==3 and game.route.blocked()==1,"Fixture is genuinely mid-service and blocked")
	game.queue_free()
	await process_frame
	game=launch()
	expect(game.route is Shift and game.route.snapshot()==blocked,"Native relaunch resumes the exact blocked board, not the starting stop")
	expect(game.classic.snapshot()==classic,"Classic state remains bit-for-bit unchanged even from the service load path")
	game._undo()
	expect(game.route.snapshot()==forecast_board,"Undo survives native interruption, including cross-platform reversal")
	game._depart()
	expect(game.route.snapshot()==blocked,"After restoring undo, relaunch did not derail gameplay")
	alter(game,func(json: Dictionary):
		if json.has("service_undo"):
			json["service_undo"].append({"malformed":true}))
	game.queue_free()
	await process_frame
	game=launch()
	expect(game.route.snapshot()==blocked and game.history.is_empty(),"An invalid undo entry discards history, not the valid active board")
	alter(game,func(json: Dictionary):
		if json.has("service_state"):
			json["service_state"]["job"]=1)
	game.queue_free()
	await process_frame
	game=launch()
	var fresh:=Shift.new()
	fresh.configure(0)
	expect(game.route.snapshot()==fresh.snapshot() and game.history.is_empty(),"Mismatched service ID discards its board and starts the chosen route cleanly")
	expect(game.classic.snapshot()==classic,"Invalid active shift never overwrites Classic")
	game._depart()
	game.selected_queue=0
	game._tap(3)
	game.selected_queue=0
	game._tap(4)
	game._depart()
	alter(game,func(json: Dictionary):
		json["service_revision"]="another-authored-version")
	game.queue_free()
	await process_frame
	game=launch()
	expect(game.route.snapshot()==fresh.snapshot() and game.history.is_empty(),"A stale authored version falls back even if all seats and identifiers are otherwise valid")

	game._leave_dispatch()
	expect(game.route.snapshot()==classic,"Returning to Classic still restores the original board")
	game._choose_shift(4)
	game.route.move(5,9)
	game._depart()
	game.route.board(7)
	game.route.board(4,1)
	game.route.move(6,5)
	game.route.board(6)
	game._depart()
	game._depart()
	var valid_pair: Dictionary=game.route.snapshot()
	expect(game.route.stop==3 and game.route.waiting==[5,5],"A linked party sits on the platform at app interruption")
	game.queue_free()
	await process_frame
	game=launch()
	expect(game.route.snapshot()==valid_pair and game.route.is_paired(0),"JSON round-trip preserves both linked waiting riders")
	alter(game,func(json: Dictionary):
		json["service_state"]["waiting"]=[5]
		json["service_state"]["cells"][4]=5)
	game.queue_free()
	await process_frame
	game=launch()
	fresh.configure(4)
	expect(game.route.snapshot()==fresh.snapshot() and game.classic.snapshot()==classic,"A forged half-pair on disk restarts this service without touching Classic")
	if failed==0:
		print("Native service may resume mid-platform with safe undo; foreign board/history fallbacks and existing Classic verified")
	quit(1 if failed>0 else 0)
