extends SceneTree

var game
var failed := false

func _initialize() -> void:
	exercise.call_deferred()

func expect(ok: bool, why: String) -> void:
	if not ok:
		failed = true
		printerr(why)

func at(index: int) -> Vector2:
	var pos: Vector2 = game.carriage.camera.unproject_position(game.carriage.spot(index)+Vector3(0,.14 if game.route.cells[index]==-1 else .43,0))
	return game.view.position+pos

func mouse(where: Vector2, down: bool) -> void:
	var e := InputEventMouseButton.new()
	e.position=where
	e.global_position=where
	e.button_index=MOUSE_BUTTON_LEFT
	e.pressed=down
	root.push_input(e,true)

func drag_to(where: Vector2) -> void:
	var e := InputEventMouseMotion.new()
	e.position=where
	e.global_position=where
	e.button_mask=MOUSE_BUTTON_MASK_LEFT
	root.push_input(e,true)

func touch(where: Vector2, down: bool) -> void:
	var e := InputEventScreenTouch.new()
	e.position=where
	e.index=0
	e.pressed=down
	root.push_input(e,true)

func touch_drag(where: Vector2) -> void:
	var e := InputEventScreenDrag.new()
	e.position=where
	e.index=0
	root.push_input(e,true)

func exercise() -> void:
	root.size=Vector2i(390,844)
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await process_frame
	await RenderingServer.frame_post_draw
	var src:=at(4)
	mouse(src,true)
	mouse(src,false)
	expect(game.route.cells[4]>=0 and not game.busy,"Normal boarding locks out the next input")
	if game.route.cells[4]>=0:
		var old: int=game.route.cells[4]
		var dest:=at(10)
		mouse(at(4),true)
		drag_to(dest)
		expect(game.carriage.get("drag_target") == 10,"No landing preview for a valid drag")
		var evidence:=OS.get_environment("DRAG_PROOF")
		if not evidence.is_empty():
			await RenderingServer.frame_post_draw
			expect(root.get_texture().get_image().save_png(evidence)==OK,"Could not save drop preview")
		mouse(dest,false)
		expect(game.route.cells[4]==-1 and game.route.cells[10]==old and game.route.moves==1,"Mouse drag did not move in one gesture")
		touch(at(10),true)
		touch_drag(at(11))
		touch(at(11),false)
		expect(game.route.cells[11]==old and game.route.moves==2,"A second, native touch drag during the tween did not move")
		touch(at(11),true)
		touch_drag(Vector2(382,625))
		touch(Vector2(382,625),false)
		expect(game.pointer==-2 and game.route.cells[11]==old and game.route.moves==2,"A release outside the board caused an unintended move")
		if not failed:
			game._undo()
			expect(game.route.cells[10]==old and game.route.moves==1,"Undo did not reverse just the second move")
		await process_frame
		await RenderingServer.frame_post_draw
	if not failed:
		print("Projected board: rapid mouse and touch drag, drop preview, cancellation and undo PASS")
	quit(1 if failed else 0)
