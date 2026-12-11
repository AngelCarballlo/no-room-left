extends SceneTree

const Shift = preload("res://scripts/shift.gd")
var game
var failures := 0

func _initialize() -> void:
	exercise.call_deferred()

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures+=1
		printerr(why)

func frames(n: int) -> void:
	for _i in range(n):
		await process_frame
		await RenderingServer.frame_post_draw

func click(where: Vector2) -> void:
	for pressed in [true,false]:
		var event := InputEventMouseButton.new()
		event.button_index=MOUSE_BUTTON_LEFT
		event.position=where
		event.global_position=where
		event.pressed=pressed
		root.push_input(event,true)

func touch(where: Vector2, down: bool, cancel := false) -> void:
	var event := InputEventScreenTouch.new()
	event.index=1
	event.position=where
	event.pressed=down
	event.canceled=cancel
	root.push_input(event,true)

func drag(where: Vector2) -> void:
	var event := InputEventScreenDrag.new()
	event.index=1
	event.position=where
	root.push_input(event,true)

func seat(i: int) -> Vector2:
	var carriage: Node3D=game.carriage
	var height:=.14 if game.route.cells[i]<0 else .43
	var point: Vector2=carriage.camera.unproject_position(carriage.spot(i)+Vector3(0,height,0))
	return game.view.get_global_rect().position+point

func action() -> void:
	click(game.ready_button.get_global_rect().get_center())
	await frames(2)
	# Exercise real animations: wait on the input lock, not fixed pixel timing.
	for _i in range(120):
		if not game.busy:
			return
		await frames(1)
	expect(false,"Action left controls locked")

func board(i: int) -> void:
	touch(seat(i),true)
	touch(seat(i),false)
	await frames(2)

func capture(name: String) -> void:
	var output:=OS.get_environment("SHIFT_PROOF")
	if not output.is_empty():
		DirAccess.make_dir_recursive_absolute(output)
		expect(root.get_texture().get_image().save_png(output.path_join(name+".png"))==OK,"Save runtime screen "+name)

func exercise() -> void:
	root.size=Vector2i(390,844)
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await frames(3)
	var injected := "--isolated-service" in OS.get_cmdline_user_args()
	if injected:
		# Narrow proof for independent model review; not a claim about the entry point.
		var service:=Shift.new()
		service.configure(0)
		game.route=service
		game.carriage.setup(service.cells)
		game.call("_refresh")
		await frames(2)
	if not game.route is Shift:
		expect(false,"A fresh integrated app must start through service")
		quit(1)
		return
	expect(game.route.stop==2 and game.route.delivered==0,"Start at Mercado")
	capture("01-mercado")
	await action()
	expect(game.route.phase()=="load" and game.ready_button.disabled,"Staged unload unlocks boarding and protects queue")
	await board(3)
	await board(4)
	await action()
	expect(game.route.stop==3 and game.route.blocked()==1,"Wrong center placement causes advertised blockage in Muelle")
	capture("02-blocked")
	click(game.undo.get_global_rect().get_center())
	await frames(2)
	expect(game.route.stop==2 and game.route.phase()=="advance","Undo works across the platform transition")
	await action()
	var before: Dictionary=game.route.snapshot()
	touch(seat(4),true)
	drag(seat(7))
	await frames(2)
	expect(game.route.snapshot()==before and game.grabbed==4,"Touch drag previews without moving a rider")
	touch(seat(7),false,true)
	await frames(2)
	expect(game.route.snapshot()==before and game.grabbed<0,"Canceled drag preserves all state")
	touch(seat(4),true)
	drag(seat(7))
	touch(seat(7),false)
	await frames(2)
	expect(game.route.remaining()==0 and game.route.blocked()==0,"Actual touch drag clears blockage and spends the only ticket")
	await action()
	expect(game.route.stop==3 and game.route.waiting.size()==2,"Muelle has its own queue")
	await board(5)
	await board(9)
	await action()
	expect(game.route.stop==4 and not game.route.finished,"Travel continues to Ribera")
	await action()
	expect(game.route.finished and game.route.outlook()["served"]==8 and game.route.outlook()["badge"]==1,"Ribera completes all eight riders at recovery grade")
	capture("03-ribera")
	if not injected:
		expect(not game.shift_marks.is_empty() and game.dispatch_marks.is_empty() and game.express_marks.is_empty(),"Through service medal saves separately")
	print("Playable Godot through service (", "isolated model" if injected else "integrated entry", "): ", "PASS" if failures==0 else "FAIL")
	quit(0 if failures==0 else 1)
