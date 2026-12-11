extends SceneTree

const Shift=preload("res://scripts/shift.gd")

var failures := 0

func _initialize() -> void:
	call_deferred("_roundtrip")

func _roundtrip() -> void:
	var scratch := OS.get_environment("XDG_DATA_HOME")
	if scratch.is_empty() or not ProjectSettings.globalize_path("user://").begins_with(scratch.path_join("godot/app_userdata")+"/"):
		printerr("Run save_test in an isolated XDG_DATA_HOME.")
		quit(2)
		return
	var scene: PackedScene = load("res://main.tscn")
	var game: Control = scene.instantiate()
	root.add_child(game)
	expect(game.route is Shift and game.route.job_id==0, "A fresh local profile starts on the first service")
	game._leave_dispatch()
	game.reduced=true
	game.music_on=false
	game.best=500
	game._tap(4)
	await process_frame
	var checkpoint: Dictionary = game.route.snapshot()
	expect(FileAccess.file_exists(game.SAVE_FILE), "Boarding wrote local versioned JSON")
	expect(FileAccess.file_exists(game.SAVE_FILE+".tmp")==false, "Temporary file was replaced by the checkpoint")
	game.queue_free()
	await process_frame
	var recovered: Control = scene.instantiate()
	root.add_child(recovered)
	expect(recovered.route.snapshot()==checkpoint and recovered.best==500 and recovered.reduced and not recovered.music_on, "Reload restores the exact local board, personal best, motion and music settings")
	var legacy := {"format":1,"route":{"v":1,"stop":0,"cells":[-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1],"waiting":[2,4,5],"score":0,"delivered":0,"finished":false},"best":700,"reduced":true}
	var old_file:=FileAccess.open(recovered.SAVE_FILE,FileAccess.WRITE)
	old_file.store_string(JSON.stringify(legacy))
	old_file.close()
	recovered.queue_free()
	await process_frame
	var migrated: Control=scene.instantiate()
	root.add_child(migrated)
	expect(migrated.best==700 and migrated.records.get("paseo",{}).get("score")==700 and migrated.music_on, "Phase-one marks migrate to the original line; no old music flag is required")
	migrated._tap(4)
	var paseo_state: Dictionary=migrated.route.snapshot()
	migrated._choose_line("ribera")
	expect(migrated.best==0 and migrated.route.line_id=="ribera", "Changing line does not borrow the old record")
	migrated._tap(3)
	var river_state: Dictionary=migrated.route.snapshot()
	migrated.queue_free()
	await process_frame
	var restored: Control=scene.instantiate()
	root.add_child(restored)
	expect(restored.route.snapshot()==river_state and restored.best==0, "Ribera reloads with its own progress")
	restored._choose_line("paseo")
	expect(restored.route.snapshot()==paseo_state and restored.best==700, "Paseo resumes its original seats, queue and record")
	restored._choose_dispatch(0)
	var certificates:Array=JSON.parse_string(FileAccess.get_file_as_string("res://tests/dispatch-routes.json"))
	for action:Array in certificates[0]:
		if action[0]=="m": restored.route.move(action[1],action[2])
		elif action[0]=="b": restored.route.board(action[2],action[1])
		else: restored._depart()
	expect(restored.route.finished and restored.dispatch_marks.get("0",-1)==1,"Completing a dispatch writes its independent record")
	restored.queue_free()
	await process_frame
	restored=scene.instantiate()
	root.add_child(restored)
	expect(restored.route.snapshot()==paseo_state and restored.best==700 and restored.dispatch_marks.get("0",-1)==1,"Reopening preserves classic journey and the dispatch mark")
	restored.express_selected=true
	restored._choose_dispatch(1)
	var express_fixtures:Array=JSON.parse_string(FileAccess.get_file_as_string("res://tests/express-routes.json"))
	for action:Array in express_fixtures[1][1]:
		if action[0]=="m": restored.route.move(action[1],action[2])
		elif action[0]=="b": restored.route.board(action[2],action[1])
		else: restored._depart()
	expect(restored.route.finished and restored.express_marks.get("1",-1)==1 and not restored.dispatch_marks.has("1"),"A win counts only in the selected express mode")
	restored.queue_free()
	await process_frame
	restored=scene.instantiate()
	root.add_child(restored)
	expect(restored.route.snapshot()==paseo_state and restored.dispatch_marks.get("0",-1)==1 and restored.express_marks.get("1",-1)==1,"Reload keeps classic and separate normal/express marks")
	restored._choose_shift(0)
	var new_routes: Array=JSON.parse_string(FileAccess.get_file_as_string("res://tests/shift-routes.json"))
	for step: Array in new_routes[0]:
		if step[0]=="d":
			restored._depart()
		elif step[0]=="b":
			restored.route.board(step[2],step[1])
		else:
			restored.route.move(step[1],step[2])
	expect(restored.route.finished and restored.shift_marks.get("0",-1)==0, "New service marks are saved separately")
	restored.queue_free()
	await process_frame
	restored=scene.instantiate()
	root.add_child(restored)
	expect(restored.route is Shift and restored.route.job_id==1 and restored.shift_marks.get("0",-1)==0, "Returning after a completed service starts the next service without losing its mark")
	restored._leave_dispatch()
	expect(restored.route.snapshot()==paseo_state and restored.best==700, "Campaign did not overwrite old Classic save")
	var corrupt := FileAccess.open(restored.SAVE_FILE,FileAccess.WRITE)
	corrupt.store_string("{invalid")
	corrupt.close()
	restored.queue_free()
	await process_frame
	var fallback: Control = scene.instantiate()
	root.add_child(fallback)
	expect(fallback.route is Shift and fallback.route.job_id==0, "Invalid local JSON returns to the authored first service")
	print("Local save checks: ", "PASS" if failures==0 else "FAILED")
	quit(0 if failures==0 else 1)

func expect(ok: bool, message: String) -> void:
	if not ok:
		printerr("FAIL: ",message)
		failures+=1
