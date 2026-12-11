extends SceneTree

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
	game.reduced=true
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
	expect(recovered.route.snapshot()==checkpoint and recovered.best==500 and recovered.reduced, "Reload restores the exact local board, personal best, and motion setting")
	var corrupt := FileAccess.open(recovered.SAVE_FILE,FileAccess.WRITE)
	corrupt.store_string("{invalid")
	corrupt.close()
	recovered.queue_free()
	await process_frame
	var fallback: Control = scene.instantiate()
	root.add_child(fallback)
	expect(fallback.route.stop==0 and fallback.route.cells.count(-1)==12, "Invalid local JSON returns to the authored first stop")
	print("Local save checks: ", "PASS" if failures==0 else "FAILED")
	quit(0 if failures==0 else 1)

func expect(ok: bool, message: String) -> void:
	if not ok:
		printerr("FAIL: ",message)
		failures+=1
