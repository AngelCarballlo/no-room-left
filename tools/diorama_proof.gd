extends SceneTree

var game
var failures:=0
var output:=""
func _initialize() -> void: run.call_deferred()

func run() -> void:
	output=OS.get_environment("ART_PROOF")
	if output.is_empty(): output="user://diorama-proof"
	DirAccess.make_dir_recursive_absolute(output)
	root.size=Vector2i(390,926)
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await frames(9)
	expect(game.size.y>=925 and game.view.size.y>=925 and game.view.position==Vector2.ZERO,"The 390×926 world extends behind the top and the thumb controls")
	for n in range(3):
		game._choose_dispatch([1,0,4][n])
		await frames(9)
		photo(["01-sun-tall","02-rain-tall","03-snow-tall"][n])
		var stable: Dictionary=game.route.snapshot()
		game.carriage.weather(game.route.stop,true)
		expect(game.route.snapshot()==stable,"Quiet and weather purely visual")
	game._choose_line("ribera")
	game.reduced=false
	game.route.stop=2
	game.route.cells.assign([2,-1,-1,4,4,-1,-1,-1,-1,-1,-1,-1])
	game.route.waiting.clear()
	game.selected_queue=-1
	game.carriage.setup(game.route.cells)
	game._refresh()
	await frames(9)
	expect(game.carriage.gate_is_open(1) and not game.carriage.gate_is_open(-1),"Right actual and left closed at Mercado")
	click_control(game.peek_button)
	await frames(3)
	photo("04-forecast-tall")
	expect(game.peek and game.carriage.gate_is_open(1) and not game.carriage.gate_is_open(-1),"Previewing the next left platform never moves the current gates")
	click_control(game.peek_button)
	click_control(game.ready_button)
	var last_rider: Node3D=game.carriage.get_node("TramRig").find_child("Traveler_2_0",true,false)
	var walked:=false
	var left_old:=false
	var arriving:=false
	var tapped:=false
	for _i in range(42):
		await RenderingServer.frame_post_draw
		if OS.get_environment("ART_FRAMES")=="1": photo("movement-%03d"%_i)
		if is_instance_valid(last_rider) and last_rider.position.x>1.5 and absf(last_rider.position.z)<.11:
			if not walked: photo("05-right-step")
			walked=true
		var stage: String=game.carriage.station_phase()
		if stage=="leaving" and game.carriage.tram.position.z>.27 and not left_old:
			left_old=true
			photo("06-tram-departs")
		if stage=="arriving" and game.carriage.tram.position.z<-.38 and not tapped:
			arriving=true
			photo("07-tram-arrives")
			var position_: Vector2=project_cell(10)
			press(position_,true)
			press(position_,false)
			tapped=true
	expect(walked and left_old and arriving,"One accepted trip shows actual directional exit, whole tram departure and whole tram arrival")
	expect(game.route.cells[10]==4 and game.route.delivered==1,"Touch down and up on the moving model hits the intended real seat and counts one delivery")
	expect(game.carriage.tram.position.is_equal_approx(Vector3.ZERO),"Carriage brakes precisely on the marked stopping point")
	game._choose_line("cumbre")
	game.route.stop=2
	game.route.waiting.assign([4])
	game.selected_queue=0
	game._refresh()
	await frames(5)
	var at:=project_cell(11)
	press(at,true)
	press(at,false)
	var entered_left:=false
	for _i in range(15):
		await RenderingServer.frame_post_draw
		var p: Node3D=game.carriage.pawns[11]
		if p.position.x >= -2.40 and p.position.x < -1.50 and absf(p.position.z)<.12 and not entered_left:
			entered_left=true
			photo("08-left-step")
	expect(entered_left and game.route.cells[11]==4,"Boarding through the other actual platform still resolves to its projected seat")
	game.reduced=true
	var stable: Dictionary=game.route.snapshot()
	game.carriage.weather(5,true)
	expect(game.carriage.station_phase()=="docked" and game.route.snapshot()==stable,"Reduced motion preserves the board and cancels all station movement")
	for field: CPUParticles3D in game.carriage.weather_regions():
		expect(not field.visible,"Reduced motion does not draw nuisance particles")
	root.size=Vector2i(320,568)
	await frames(6)
	photo("09-short")
	expect(game.view.size==game.size and game.route.cells[11]==4,"Short portrait keeps full scene and the same occupant")
	print("Playable Godot full-bleed railway proof: ","PASS" if failures==0 else "FAIL")
	quit(0 if failures==0 else 1)

func expect(ok: bool, msg: String) -> void:
	if not ok:
		failures+=1
		printerr("FAIL: ",msg)

func project_cell(index: int) -> Vector2:
	var high:=.14 if game.route.cells[index]==-1 else .43
	var local: Vector2=game.carriage.camera.unproject_position(game.carriage.board_global(index,high))
	expect(game.carriage.hit(local)==index,"Projected moving/global hit points to same cell")
	return game.view.get_global_transform_with_canvas()*local

func click_control(control: Control) -> void:
	var p: Vector2=control.get_global_transform_with_canvas()*(control.size*.5)
	press(p,true)
	press(p,false)

func press(p: Vector2, down: bool) -> void:
	var e:=InputEventMouseButton.new()
	e.position=p;e.global_position=p;e.button_index=MOUSE_BUTTON_LEFT;e.pressed=down
	root.push_input(e,true)

func frames(n: int) -> void:
	for _i in range(n):
		await process_frame
		await RenderingServer.frame_post_draw

func photo(name_: String) -> void:
	var im:=root.get_texture().get_image()
	im.save_png(output.path_join(name_+".png"))
