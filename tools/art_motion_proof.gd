extends SceneTree

var game
var failures:=0
var out: String

func _initialize() -> void:
	exercise.call_deferred()

func expect(ok: bool, why: String) -> void:
	if not ok:
		failures+=1
		printerr(why)

func press(where: Vector2, down: bool) -> void:
	var e:=InputEventMouseButton.new()
	e.pressed=down
	e.position=where
	e.global_position=where
	e.button_index=MOUSE_BUTTON_LEFT
	root.push_input(e,true)

func click(where: Vector2) -> void:
	press(where,true)
	press(where,false)

func hit(index: int) -> Vector2:
	var point:Vector2=game.carriage.camera.unproject_position(game.carriage.spot(index)+Vector3(0,.14 if game.route.cells[index]==-1 else .43,0))
	return game.view.position+point

func frame() -> void:
	await process_frame
	await RenderingServer.frame_post_draw

func photo(name: String) -> void:
	if not out.is_empty():
		expect(root.get_texture().get_image().save_png(out.path_join(name+".png"))==OK,"Save runtime screenshot "+name)

func exercise() -> void:
	out=OS.get_environment("ART_PROOF")
	if not out.is_empty():
		DirAccess.make_dir_recursive_absolute(out)
	root.size=Vector2i(390,844)
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await frame()
	await frame()
	for n in range(3):
		game._choose_dispatch([1,0,4][n])
		for _i in range(4): await frame()
		photo(["01-sun","02-rain","03-snow"][n])
		var stable:Dictionary=game.route.snapshot()
		game.carriage.weather(game.route.stop,true)
		expect(game.route.snapshot()==stable,"Weather/reduced motion must not touch the puzzle")
	game._leave_dispatch()
	game._choose_line("cumbre")
	game.route.stop=2
	game.route.waiting.assign([4])
	game.selected_queue=0
	game._refresh()
	click(hit(11))
	var pawn:Node3D=game.carriage.pawns[11]
	var got_stride:=false
	var opening:=false
	var saw_orientation:=false
	var pose: Array=pawn.get_meta("rig",[])
	for _i in range(16):
		await frame()
		if pawn.position.x < -1.50 and pawn.position.x > -2.44 and absf(pawn.position.z)<.12:
			if not opening: photo("04-left-step")
			opening=true
		if not pose.is_empty():
			var left:Node3D=pose[1]
			var right:Node3D=pose[2]
			got_stride=got_stride or (absf(left.position.z-right.position.z)>.10)
		saw_orientation=saw_orientation or absf(pawn.rotation.y-deg_to_rad(-10.0))>.50
	expect(opening and got_stride and saw_orientation,"Moving feet and turning pose must follow the actual gate, not slide rigidly")
	expect(pawn.position.is_equal_approx(game.carriage.spot(11)),"Movement cannot alter the chosen seat")
	if not pose.is_empty():
		expect(is_zero_approx(pose[1].position.z) and is_zero_approx(pose[2].position.z),"Rig settles to neutral after boarding")
	game.reduced=true
	game.route.waiting.assign([5])
	game.selected_queue=0
	click(hit(8))
	expect(game.carriage.pawns[8].position.is_equal_approx(game.carriage.spot(8)),"Reduced motion boards without animation")
	game.reduced=false
	game._choose_line("ribera")
	game.route.stop=2
	game.route.cells.assign([2,-1,-1,4,4,-1,-1,-1,-1,-1,-1,-1])
	game.route.waiting.clear()
	game.selected_queue=-1
	game.carriage.setup(game.route.cells)
	game._refresh()
	var exit_pawn:Node3D=game.carriage.pawns[0]
	var exit_rig: Array=exit_pawn.get_meta("rig",[])
	click(Vector2(194,790))
	var right_step:=false
	for _i in range(22):
		await frame()
		if is_instance_valid(exit_pawn) and exit_pawn.position.x>1.5 and absf(exit_pawn.position.z)<.12 and not exit_rig.is_empty():
			if absf(exit_rig[1].position.z-exit_rig[2].position.z)>.06 and not right_step:
				right_step=true
				photo("05-right-step")
	expect(right_step and not is_instance_valid(exit_pawn) and game.route.delivered==1,"Actual exit also walks through its open gate and scores exactly once")
	print("Playable Godot art and gait proof: ","PASS" if failures==0 else "FAIL")
	quit(0 if failures==0 else 1)
